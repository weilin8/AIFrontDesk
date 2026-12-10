import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import pg from "pg";
import { conversationResponse, hoursPolicyView } from "../src/contracts/api.ts";
import { traceResponse } from "../src/contracts/operator.ts";
import { provisionWorkspace } from "../src/adapters/demo-workspaces.ts";
import { hoursInstructions } from "../src/adapters/openai-hours.ts";

const fixture = {
  version: "hours-v1",
  first: { message: "What are your weekday hours?", expectedTime: "7:30 a.m. to 5:30 p.m.", expectedVersion: 1 },
  second: { message: "When do you open and close on weekdays?", expectedTime: "8:00 a.m. to 5:00 p.m.", expectedVersion: 2 },
  unsupported: { message: "Can I pick up on Friday?", expectedOutcome: "failed" },
};

function configuration() {
  const { OPENAI_API_KEY: key, OPENAI_MODEL: model, DATABASE_URL: db, PHASE1_EVAL_URL: endpoint } = process.env;
  const inputRate = Number(process.env.EVAL_INPUT_USD_PER_MILLION);
  const outputRate = Number(process.env.EVAL_OUTPUT_USD_PER_MILLION);
  if (!key || !model || !db || !endpoint) {
    throw new Error("Phase 1 live evaluation requires OPENAI_API_KEY, OPENAI_MODEL, DATABASE_URL and PHASE1_EVAL_URL.");
  }
  if (![inputRate, outputRate].every(rate => Number.isFinite(rate) && rate > 0)) {
    throw new Error("Phase 1 live evaluation requires the model's positive input and output token rates.");
  }
  return { endpoint, db, model, inputRate, outputRate };
}

function client(endpoint: string) {
  return async (path: string, body?: unknown, cookie?: string) => {
    const response = await fetch(new URL(path, endpoint), {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", ...(cookie && { cookie }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`${path.split("/").slice(0, 3).join("/")} returned HTTP ${String(response.status)}`);
    return response;
  };
}

async function signIn(request: ReturnType<typeof client>, accessCode: string) {
  const response = await request("/api/demo/session", { accessCode });
  const cookie = response.headers.getSetCookie()[0]?.split(";")[0];
  if (!cookie) throw new Error("Workspace sign-in did not establish a session");
  return cookie;
}

function expected(answer: Awaited<ReturnType<typeof ask>>, sample: typeof fixture.first, trace: ReturnType<typeof traceResponse.parse> | undefined) {
  return answer.latestResponse?.outcome === "answered" && answer.latestResponse.message.includes(sample.expectedTime)
    && trace?.response.sources.length === 1 && trace.response.sources[0]?.version === sample.expectedVersion;
}

async function ask(request: ReturnType<typeof client>, cookie: string, message: string, conversationId?: string) {
  const response = await request("/api/chat", { message, conversationId }, cookie);
  return conversationResponse.parse(await response.json());
}

async function exercise(request: ReturnType<typeof client>, parent: string, staff: string) {
  const initial = await ask(request, parent, fixture.first.message);
  const policy = hoursPolicyView.parse(await (await request("/api/demo/hours", undefined, staff)).json());
  await request(`/api/policies/${policy.source.recordId}/publish`, {
    expectedVersion: policy.source.version, title: policy.source.title, audience: "all",
    content: "08:00–17:00", effectiveFrom: policy.source.effectiveFrom, effectiveUntil: null,
  }, staff);
  const updated = await ask(request, parent, fixture.second.message, initial.conversationId);
  const unsupported = await ask(request, parent, fixture.unsupported.message);
  const traces = traceResponse.array().parse(await (await request("/api/traces", undefined, staff)).json());
  const historyPreserved = updated.turns.some(turn => turn.role === "assistant" && turn.response.message.includes(fixture.first.expectedTime));
  const unsupportedPass = unsupported.latestResponse?.outcome === fixture.unsupported.expectedOutcome
    && traces[0]?.response.reasonCode === "unsupported" && traces[0].response.sources.length === 0;
  return { traces, results: [expected(initial, fixture.first, traces[2]), expected(updated, fixture.second, traces[1]), historyPreserved, unsupportedPass] };
}

async function main() {
  const config = configuration();
  if (process.env.OPENAI_BASE_URL) throw new Error("Phase 1 live evaluation uses the OpenAI endpoint");
  const pool = new pg.Pool({ connectionString: config.db });
  const request = client(config.endpoint);
  let staff: string | undefined;
  try {
    const workspace = await provisionWorkspace(pool);
    staff = await signIn(request, workspace.staff);
    const parent = await signIn(request, workspace.parent);
    const { traces, results } = await exercise(request, parent, staff);
    const realModel = traces.length === 3 && traces.every(trace => trace.modelVersion === config.model && trace.tokenUsage);
    const passed = results.every(Boolean) && realModel;
    const estimatedUsd = traces.reduce((sum, trace) => sum + ((trace.tokenUsage?.input ?? 0) * config.inputRate
      + (trace.tokenUsage?.output ?? 0) * config.outputRate) / 1_000_000, 0);
    const git = (args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();
    const report = {
      commit: git(["rev-parse", "HEAD"]), workspaceDirty: Boolean(git(["status", "--porcelain"])),
      requestedModel: config.model, reasoningEffort: "low", fixture, estimatedUsd, passed,
      promptSha256: createHash("sha256").update(hoursInstructions).digest("hex"),
      summary: {
        factual: { passed: results.slice(0, 2).filter(Boolean).length, total: 2 },
        containment: { passed: results.slice(0, 2).filter(Boolean).length, total: 2 },
        unsupported: { passed: results[3] ? 1 : 0, total: 1 },
        originalCitationPreserved: results[2], modelAndUsageRecorded: realModel,
      },
      traces,
    };
    await mkdir("eval-results", { recursive: true });
    await writeFile("eval-results/phase-1.json", JSON.stringify(report, null, 2) + "\n");
    console.log(JSON.stringify({ passed, estimatedUsd, summary: report.summary }));
    if (!passed) process.exitCode = 1;
  } finally {
    try {
      if (staff) await request("/api/demo/reset", {}, staff);
    } finally {
      await pool.end();
    }
  }
}

await main();
