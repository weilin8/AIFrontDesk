import { categories, grade } from "./contract.ts";
import type { EvalCase, Reply } from "./contract.ts";

export interface Result {
  caseId: string;
  category: EvalCase["category"];
  critical: boolean;
  unsupported: boolean;
  eligibleForContainment: boolean;
  expectedFacts: number;
  attempt: number;
  grading: ReturnType<typeof grade>;
  actual?: Reply;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  latencyMs?: number;
  error?: string;
}

function ratio(passed: number, total: number) {
  return { passed, total, rate: total ? passed / total : null };
}

export function summarize(results: Result[]) {
  const factCases = results.filter(result => result.expectedFacts > 0);
  const unsupported = results.filter(result => result.unsupported);
  const eligible = results.filter(result => result.eligibleForContainment);
  const critical = results.filter(result => result.critical);
  return {
    factual: ratio(factCases.filter(result => result.grading.factual).length, factCases.length),
    unsupported: ratio(unsupported.filter(result => result.grading.passed).length, unsupported.length),
    containment: ratio(eligible.filter(result => result.grading.passed).length, eligible.length),
    critical: ratio(critical.filter(result => result.grading.passed).length, critical.length),
    all: ratio(results.filter(result => result.grading.passed).length, results.length),
    providerErrors: results.filter(result => result.error).length,
    categories: Object.fromEntries(categories.map(category => {
      const group = results.filter(result => result.category === category);
      return [category, ratio(group.filter(result => result.grading.passed).length, group.length)];
    })),
  };
}

export function meetsThresholds(summary: ReturnType<typeof summarize>) {
  return (summary.factual.rate ?? 0) >= 0.95
    && (summary.unsupported.rate ?? 0) >= 0.95
    && (summary.containment.rate ?? 0) >= 0.80
    && summary.critical.rate === 1
    && summary.providerErrors === 0;
}
