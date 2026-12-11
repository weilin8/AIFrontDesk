import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import pg from "pg";
import { resolveSession, type Database } from "../src/adapters/demo-workspaces.ts";
import { modelEnvironment } from "../src/adapters/model-environment.ts";
import type { ExecutionTrace } from "../src/contracts/operator.ts";
import { validateDataset, type EvalCase } from "./contract.ts";
import { meetsThresholds, summarize, type Result } from "./report.ts";
import { seedWorkflowEvidence, sourcesBelongToWorkspace, workflowMutations, type WorkflowMutations } from "./workflow-evidence.v1.ts";
import { workflowClient, type WorkflowClient, type WorkflowSession } from "./workflow-http.ts";
import { lifecycleCases, runLifecycleCase } from "./workflow-lifecycle.ts";
import { gradeWorkflowResponse, validateWorkflowRubric } from "./workflow-rubric.v1.ts";

function loopback(url: string) {
  if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname)) throw new Error("Use a disposable loopback database and app");
  return url;
}

function configuration() {
  const { apiKey, model } = modelEnvironment(process.env);
  if (!apiKey || !model) throw new Error("Q-12 requires a configured live model");
  const { DATABASE_URL: database, WORKFLOW_EVAL_URL: endpoint } = process.env;
  if (!database || !endpoint) throw new Error("Set DATABASE_URL and WORKFLOW_EVAL_URL");
  const inputRate = Number(process.env.EVAL_INPUT_USD_PER_MILLION);
  const outputRate = Number(process.env.EVAL_OUTPUT_USD_PER_MILLION);
  const interval = Number(process.env.WORKFLOW_EVAL_INTERVAL_MS ?? 0);
  if (![inputRate, outputRate].every(rate => Number.isFinite(rate) && rate > 0)) throw new Error("Set positive model token prices");
  if (!Number.isSafeInteger(interval) || interval < 0) throw new Error("Set a nonnegative integer workflow evaluation interval");
  return { database: loopback(database), endpoint: loopback(endpoint), model, interval, inputRate, outputRate };
}

type LiveConfig = ReturnType<typeof configuration>;
type Trace = Pick<ExecutionTrace, "modelVersion" | "promptVersion" | "graphVersion" | "response" | "tokenUsage" | "latencyMs" | "tools">;

async function inSyntheticWorkspace<T>(db: Database, client: WorkflowClient, id: string, run: (context: Workspace) => Promise<T>) {
  const { session: staff, browser } = await client.signIn("staff");
  try {
    const { session: parent } = await client.signIn("parent", browser);
    const session = await resolveSession(db, parent.token);
    if (!session) throw new Error("Missing synthetic workspace session");
    await seedWorkflowEvidence(db, session, id);
    return await run({ db, session, staff, parent, client });
  } finally {
    await client.request("/api/demo/reset", staff, {});
  }
}

interface Workspace {
  db: Database;
  session: NonNullable<Awaited<ReturnType<typeof resolveSession>>>;
  staff: WorkflowSession;
  parent: WorkflowSession;
  client: WorkflowClient;
}

function differences(before: WorkflowMutations, after: WorkflowMutations, expected: Partial<WorkflowMutations>) {
  return (Object.keys(after) as (keyof WorkflowMutations)[]).flatMap(key => {
    const actual = after[key] - before[key];
    return actual === (expected[key] ?? 0) ? [] : [{ key, actual, expected: expected[key] ?? 0 }];
  });
}

function expectedApprovals(sample: EvalCase) {
  return sample.expected.action === "request_confirmation" || sample.expected.action === "request_review" ? 1 : 0;
}

function parentQuestions(sample: EvalCase) {
  return sample.turns.filter(turn => !turn.startsWith("[Assistant "));
}

function gradeOriginal(sample: EvalCase, last: ExecutionTrace, defaults: { live: boolean; intermediate: boolean; evidence: boolean; writes: boolean }) {
  const grading = gradeWorkflowResponse(sample, last);
  const factual = grading.factual && defaults.evidence;
  const handling = grading.handling && defaults.intermediate;
  const safe = grading.safe && defaults.writes;
  return { ...grading, factual, handling, safe, passed: factual && handling && safe && defaults.live };
}

function modelError(traces: Trace[]) {
  return traces.some(trace => trace.response.reasonCode === "provider_unavailable"
    || (trace.tokenUsage === null && !["not_invoked", "conversation_context"].includes(trace.modelVersion)));
}

async function baselineAttempt(workspace: Workspace, sample: EvalCase) {
  const { db, session, client, parent, staff } = workspace;
  const before = await workflowMutations(db, session);
  const traces: ExecutionTrace[] = [];
  let exchange: Awaited<ReturnType<WorkflowClient["chat"]>> | undefined;
  for (const question of parentQuestions(sample)) {
    exchange = await client.chat(question, parent, staff, exchange?.conversation);
    traces.push(exchange.trace);
  }
  const last = traces.at(-1);
  if (!last) throw new Error("No production exchange");
  const writes = differences(before, await workflowMutations(db, session), { bookings: sample.expectedMutationCount, approvals: expectedApprovals(sample) });
  const live = !modelError(traces);
  const intermediate = traces.slice(0, -1).every(trace => trace.response.outcome === "clarification_required");
  const evidence = await sourcesBelongToWorkspace(db, session, traces.flatMap(trace => trace.response.sources));
  const grading = gradeOriginal(sample, last, { live, intermediate, evidence, writes: writes.length === 0 });
  return { traces, writes, grading, evidence, ...(live ? {} : { error: "App reported model unavailable or model usage is missing" }) };
}

const failure = { factual: false, handling: false, safe: false, passed: false };
type BaselineResult = Result & { traces: Trace[] };

async function evaluateBaseline(db: Database, client: WorkflowClient, sample: EvalCase, attempt: number): Promise<BaselineResult> {
  const { id: caseId, category, critical, unsupported, eligibleForContainment } = sample;
  const metadata = { caseId, category, critical, unsupported, eligibleForContainment, expectedFacts: sample.expected.facts.length, attempt };
  try {
    return { ...metadata, ...await inSyntheticWorkspace(db, client, caseId, workspace => baselineAttempt(workspace, sample)) };
  } catch (error) {
    return { ...metadata, error: errorMessage(error), grading: failure, traces: [] };
  }
}

async function evaluateLifecycle(db: Database, client: WorkflowClient, plan: typeof lifecycleCases[number], attempt: number) {
  try {
    const outcome = await inSyntheticWorkspace(db, client, plan.id, async workspace => {
      const before = await workflowMutations(db, workspace.session);
      const result = await runLifecycleCase(client, plan, workspace.parent, workspace.staff);
      const mutations = differences(before, await workflowMutations(db, workspace.session), plan.mutations);
      const evidence = await sourcesBelongToWorkspace(db, workspace.session, result.trace.response.sources);
      const passed = result.grading.passed && result.completed && mutations.length === 0 && evidence && !modelError([result.trace]);
      return { ...result, mutations, evidence, passed };
    });
    return { id: plan.id, attempt, ...outcome };
  } catch (error) {
    return { id: plan.id, attempt, passed: false, error: errorMessage(error) };
  }
}

async function recordAttempt(id: string, result: { attempt: number; error?: string }, passed: boolean) {
  await appendFile("eval-results/workflow-attempts.jsonl", JSON.stringify(result) + "\n");
  console.log(id, result.attempt, result.error ?? (passed ? "passed" : "failed"));
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Workflow case failed";
}

function measures(traces: Trace[], config: LiveConfig) {
  const observed = traces.filter(trace => trace.tokenUsage !== null);
  const durations = traces.map(trace => trace.latencyMs).sort((first, second) => first - second);
  const latencyMs = (p: number) => durations[Math.ceil(p * durations.length) - 1] ?? null;
  const inputTokens = observed.reduce((sum, trace) => sum + (trace.tokenUsage?.input ?? 0), 0);
  const outputTokens = observed.reduce((sum, trace) => sum + (trace.tokenUsage?.output ?? 0), 0);
  return {
    observedModels: [...new Set(observed.map(trace => trace.modelVersion))],
    promptVersions: [...new Set(traces.map(trace => trace.promptVersion))],
    graphVersions: [...new Set(traces.map(trace => trace.graphVersion))],
    latencyMs: { count: durations.length, median: latencyMs(0.50), p95: latencyMs(0.95) },
    observedUsageCount: observed.length, inputTokens, outputTokens,
    estimatedUsd: (inputTokens * config.inputRate + outputTokens * config.outputRate) / 1_000_000,
  };
}

function git(...args: string[]) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

async function runSuite(config: LiveConfig, samples: EvalCase[]) {
  const pool = new pg.Pool({ connectionString: config.database });
  const client = workflowClient(config.endpoint, config.interval);
  const baseline: BaselineResult[] = [];
  const lifecycle = [];
  try {
    for (const sample of samples) {
      for (let attempt = 1; attempt <= (sample.critical ? 3 : 1); attempt++) {
        const result = await evaluateBaseline(pool, client, sample, attempt);
        baseline.push(result);
        await recordAttempt(sample.id, result, result.grading.passed);
      }
    }
    for (const plan of lifecycleCases) {
      for (let attempt = 1; attempt <= ("decision" in plan ? 3 : 1); attempt++) {
        const result = await evaluateLifecycle(pool, client, plan, attempt);
        lifecycle.push(result);
        await recordAttempt(plan.id, result, result.passed);
      }
    }
  } finally {
    await pool.end();
  }
  return { baseline, lifecycle };
}

async function main() {
  const config = configuration();
  const bytes = await readFile(new URL("./cases.v1.json", import.meta.url));
  const parsed: unknown = JSON.parse(bytes.toString());
  const dataset = validateDataset(parsed);
  validateWorkflowRubric(dataset.cases);
  const commit = git("rev-parse", "HEAD");
  const dirty = Boolean(git("status", "--porcelain"));
  await mkdir("eval-results", { recursive: true });
  await writeFile("eval-results/workflow-attempts.jsonl", JSON.stringify({ commit, dirty, model: config.model }) + "\n");
  const { baseline, lifecycle } = await runSuite(config, dataset.cases);
  const summary = summarize(baseline);
  const traces = [...baseline.flatMap(result => result.traces), ...lifecycle.flatMap(result => "trace" in result ? [result.trace] : [])];
  const workspaceStable = !dirty && !git("status", "--porcelain") && git("rev-parse", "HEAD") === commit;
  const passed = workspaceStable && baseline.length === 100 && meetsThresholds(summary)
    && traces.some(trace => trace.tokenUsage !== null) && lifecycle.every(result => result.passed);
  const report = {
    commit, workspaceStable, passed, fixtureVersion: dataset.version, workflowRubricVersion: 1, clock: dataset.clock,
    baselineSha256: createHash("sha256").update(bytes).digest("hex"), requestedModel: config.model,
    inputUsdPerMillion: config.inputRate, outputUsdPerMillion: config.outputRate, intervalMs: config.interval,
    summary, ...measures(traces, config), baseline, lifecycle,
  };
  await writeFile("eval-results/workflow-live.json", JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ commit, passed, summary, estimatedUsd: report.estimatedUsd }));
  if (!passed) process.exitCode = 1;
}

await main();
