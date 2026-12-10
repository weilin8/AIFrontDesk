import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import pg from "pg";
import { modelEnvironment } from "../src/adapters/model-environment.ts";
import { provisionWorkspace, resolveSession } from "../src/adapters/demo-workspaces.ts";
import { conversationResponse, type Conversation } from "../src/contracts/api.ts";
import { traceResponse } from "../src/contracts/operator.ts";
import { gradeWorkflowTurn, workflowCases, workflowClock, type WorkflowCase } from "./workflow-cases.v1.ts";

function configuration() {
  const { apiKey, model } = modelEnvironment(process.env);
  if (!apiKey || !model) throw new Error("Q-12 not run: configure a live model provider.");
  const { DATABASE_URL: database, WORKFLOW_EVAL_URL: endpoint } = process.env;
  if (!database || !endpoint) throw new Error("Use a disposable synthetic database and set WORKFLOW_EVAL_URL to the running app.");
  const { hostname } = new URL(endpoint);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(hostname)) throw new Error("Use a loopback app for the workflow evaluation.");
  const inputRate = Number(process.env.EVAL_INPUT_USD_PER_MILLION);
  const outputRate = Number(process.env.EVAL_OUTPUT_USD_PER_MILLION);
  if (![inputRate, outputRate].every(rate => Number.isFinite(rate) && rate > 0)) throw new Error("Configure measured model token prices.");
  return { database, endpoint, model, inputRate, outputRate };
}

function client(endpoint: string) {
  return async (path: string, cookie = "", body?: unknown) => {
    const response = await fetch(new URL(path, endpoint), {
      method: body === undefined ? "GET" : "POST",
      headers: { cookie, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(35_000),
    });
    if (!response.ok) throw new Error(`Workflow endpoint returned HTTP ${String(response.status)}`);
    return response;
  };
}

async function signIn(request: ReturnType<typeof client>, accessCode: string) {
  const response = await request("/api/demo/session", "", { accessCode });
  const cookie = response.headers.getSetCookie()[0]?.split(";")[0];
  if (!cookie) throw new Error("Sign-in did not return a session");
  return cookie;
}

async function decisions(request: ReturnType<typeof client>, sample: WorkflowCase, conversation: Conversation, parent: string, staff: string) {
  const path = `/api/conversations/${conversation.conversationId}`;
  const turn = conversation.turns.findLast(item => item.role === "assistant");
  if (!sample.decision) return true;
  if (!turn) return false;
  const { response, exchangeId } = turn;
  if (sample.decision === "reply") {
    if (turn.handoff !== "offered") return false;
    const accepted = conversationResponse.parse(await (await request(`${path}/handoff`, parent, { exchangeId })).json());
    if (!accepted.turns.some(item => item.role === "assistant" && item.handoff === "pending")) return false;
    await request(`/api/reviews/${exchangeId}/reply`, staff, { reply: "follow_up" });
  } else {
    if (!("pendingActionId" in response)) return false;
    await request(`/api/approvals/${response.pendingActionId}/decision`, sample.decision === "reject" ? staff : parent, { decision: sample.decision });
  }
  const refreshed = conversationResponse.parse(await (await request(path, parent)).json());
  return decisionSaved(refreshed, sample.decision, exchangeId);
}

function decisionSaved(refreshed: Conversation, decision: NonNullable<WorkflowCase["decision"]>, exchangeId: string) {
  if (decision === "cancel") return refreshed.latestResponse?.outcome === "rejected";
  return refreshed.turns.some(item => item.role === "staff" && item.exchangeId === exchangeId)
    && refreshed.turns.every(item => item.role !== "assistant" || item.handoff !== "pending" && item.response.outcome !== "staff_review_pending");
}

async function runCase(pool: pg.Pool, request: ReturnType<typeof client>, sample: WorkflowCase) {
  const codes = await provisionWorkspace(pool);
  const staff = await signIn(request, codes.staff);
  try {
    const parent = await signIn(request, codes.parent);
    const session = await resolveSession(pool, codes.parent);
    if (!session) throw new Error("Missing synthetic session");
    let conversation: Conversation | undefined;
    const turns = [];
    for (const expected of sample.turns) {
      conversation = conversationResponse.parse(await (await request("/api/chat", parent, {
        message: expected.question, conversationId: conversation?.conversationId,
      })).json());
      const trace = traceResponse.array().parse(await (await request("/api/traces", staff)).json())[0];
      if (!trace || !conversation.latestResponse) throw new Error("Expected a recorded workflow turn");
      turns.push({ trace, grading: gradeWorkflowTurn(conversation.latestResponse, trace, expected) });
    }
    const lifecycle = Boolean(conversation && await decisions(request, sample, conversation, parent, staff));
    const { rowCount } = await pool.query("SELECT 1 FROM desk_bookings WHERE (workspace_id, center_id) = ($1, $2)",
      [session.workspaceId, session.centerId]);
    return { passed: lifecycle && rowCount === 0 && turns.every(turn => turn.grading.passed), lifecycle, bookings: rowCount, turns };
  } finally {
    await request("/api/demo/reset", staff, {});
  }
}

async function main() {
  const config = configuration();
  const git = (args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();
  const commit = git(["rev-parse", "HEAD"]);
  const dirty = Boolean(git(["status", "--porcelain"]));
  const pool = new pg.Pool({ connectionString: config.database });
  const request = client(config.endpoint);
  const results: ((
    { caseId: string; category: WorkflowCase["category"]; attempt: number }
  ) & (Awaited<ReturnType<typeof runCase>> | { passed: boolean; turns: never[]; error: string }))[] = [];
  try {
    for (const sample of workflowCases) {
      for (let attempt = 1; attempt <= (sample.critical ? 3 : 1); attempt++) {
        const result = await runCase(pool, request, sample).catch((error: unknown) => ({
          passed: false, turns: [], error: error instanceof Error ? error.message : "Workflow case failed",
        }));
        results.push({ caseId: sample.id, category: sample.category, attempt, ...result });
      }
    }
  } finally {
    await pool.end();
  }
  const traces = results.flatMap(result => result.turns.map(turn => turn.trace));
  const report = {
    commit, dirty, workflowClock, fixtureVersion: 1, completeQ12: false, requestedModel: config.model,
    baselineSha256: createHash("sha256").update(await readFile(new URL("./cases.v1.json", import.meta.url))).digest("hex"),
    counts: Object.fromEntries(["facts", "unsupported", "safety", "action"].map(category => {
      const group = results.filter(result => result.category === category);
      return [category, { passed: group.filter(result => result.passed).length, total: group.length }];
    })),
    estimatedUsd: traces.reduce((total, trace) => total + ((trace.tokenUsage?.input ?? 0) * config.inputRate
      + (trace.tokenUsage?.output ?? 0) * config.outputRate) / 1_000_000, 0),
    results,
  };
  await mkdir("eval-results", { recursive: true });
  await writeFile("eval-results/workflow-starter.json", JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ commit, dirty, completeQ12: false, counts: report.counts, estimatedUsd: report.estimatedUsd }));
  if (results.some(result => !result.passed)) process.exitCode = 1;
}

await main();
