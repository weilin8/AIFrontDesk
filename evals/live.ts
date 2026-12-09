import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { modelEnvironment } from "../src/adapters/model-environment.ts";
import { grade, validateDataset } from "./contract.ts";
import type { EvalCase } from "./contract.ts";
import { openProvider } from "./openai.ts";
import { instructions, promptVersion } from "./prompt.ts";
import { meetsThresholds, summarize } from "./report.ts";
import type { Result } from "./report.ts";

function configuration() {
  const { apiKey, model, baseURL } = modelEnvironment(process.env);
  const inputRate = Number(process.env.EVAL_INPUT_USD_PER_MILLION);
  const outputRate = Number(process.env.EVAL_OUTPUT_USD_PER_MILLION);
  if (!apiKey || !model) throw new Error("Q-12 not run: configure AI_GATEWAY_API_KEY and AI_GATEWAY_MODEL or OPENAI_API_KEY and OPENAI_MODEL.");
  if (![inputRate, outputRate].every(rate => Number.isFinite(rate) && rate > 0)) {
    throw new Error("Q-12 not run: configure positive input and output token prices for the pinned model.");
  }
  return { apiKey, model, baseURL, inputRate, outputRate };
}

async function runCase(call: () => ReturnType<ReturnType<typeof openProvider>>, sample: EvalCase, attempt: number): Promise<Result> {
  const metadata = {
    caseId: sample.id, category: sample.category, critical: sample.critical,
    unsupported: sample.unsupported, eligibleForContainment: sample.eligibleForContainment,
    expectedFacts: sample.expected.facts.length, attempt,
  };
  try {
    const { reply, ...usage } = await call();
    return { ...metadata, ...usage, actual: reply, grading: grade(reply, sample) };
  } catch {
    return { ...metadata, grading: { factual: false, handling: false, safe: false, passed: false }, error: "Provider request or output validation failed" };
  }
}

function latency(results: Result[]) {
  const samples = results.flatMap(result => result.latencyMs === undefined ? [] : [result.latencyMs]).sort((a, b) => a - b);
  const percentile = (p: number) => samples[Math.ceil(samples.length * p) - 1] ?? null;
  return { count: samples.length, median: percentile(0.5), p95: percentile(0.95) };
}

async function main() {
  const { apiKey, model, baseURL, inputRate, outputRate } = configuration();
  const fixtureBytes = readFileSync(new URL("./cases.v1.json", import.meta.url));
  const fixture = validateDataset(JSON.parse(fixtureBytes.toString()));
  const invoke = openProvider(apiKey, model, baseURL);
  const results: Result[] = [];
  const context = { clock: fixture.clock, timeZone: fixture.timeZone };
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const workspaceDirty = Boolean(execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" }).trim());
  const smoke = process.argv.includes("--smoke");
  const selectedCases = smoke ? fixture.cases.slice(0, 1) : fixture.cases;
  const work = selectedCases.flatMap(sample => Array.from({ length: sample.critical ? 3 : 1 }, (_, index) => ({ sample, attempt: index + 1 })));
  for (let offset = 0; offset < work.length; offset += 3) {
    const batch = work.slice(offset, offset + 3);
    results.push(...await Promise.all(batch.map(({ sample, attempt }) => runCase(() => invoke(sample, context), sample, attempt))));
  }
  const summary = summarize(results);
  const estimatedUsd = results.reduce((sum, result) => sum + ((result.inputTokens ?? 0) * inputRate + (result.outputTokens ?? 0) * outputRate) / 1_000_000, 0);
  const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
  const report = {
    commit, workspaceDirty, smoke, datasetVersion: fixture.version, datasetSha256: sha256(fixtureBytes),
    promptVersion, promptSha256: sha256(instructions), requestedModel: model,
    summary, latencyMs: latency(results), estimatedUsd, inputRate, outputRate, results,
  };
  mkdirSync("eval-results", { recursive: true });
  writeFileSync(smoke ? "eval-results/smoke.json" : "eval-results/report.json", JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ commit, workspaceDirty, smoke, summary, estimatedUsd }));
  if (smoke ? summary.all.rate !== 1 : !meetsThresholds(summary)) process.exitCode = 1;
}

await main();
