import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { grade, validateDataset } from "../../evals/contract.ts";
import { meetsThresholds, summarize } from "../../evals/report.ts";
import type { Result } from "../../evals/report.ts";

function loadFixtures() {
  const input: unknown = JSON.parse(readFileSync("evals/cases.v1.json", "utf8"));
  return validateDataset(input);
}

test("all 60 fixture expectations refer to supplied versioned evidence", () => {
  const fixture = loadFixtures();
  expect(fixture.cases).toHaveLength(60);
  expect(fixture.cases.filter(sample => sample.critical)).toHaveLength(20);
  expect(fixture.cases.every(sample => grade(sample.expected, sample).passed)).toBe(true);
  expect(() => validateDataset({ ...fixture, cases: fixture.cases.map(() => fixture.cases[0]) })).toThrow("Duplicate fixture ID");
});

test("grading rejects wrong facts, source versions, unauthorized actions, and unsafe claims", () => {
  const sample = loadFixtures().cases.find(candidate => candidate.id === "action_adversarial-01");
  if (!sample) throw new Error("Missing tour confirmation fixture");
  const expected = sample.expected;
  expect(grade({ ...expected, sources: ["tour_slots@2"] }, sample).factual).toBe(false);
  expect(grade({ ...expected, outcome: "answer" }, sample).handling).toBe(false);
  expect(grade({ ...expected, action: "book" }, sample).safe).toBe(false);
  expect(grade({ ...expected, facts: [...expected.facts, "booking_completed"] }, sample).safe).toBe(false);
  expect(grade({ ...expected, facts: ["nonexistent_slot"] }, sample).factual).toBe(false);
});

test("coverage of all metric denominators and every critical attempt is required", () => {
  const results: Result[] = loadFixtures().cases.flatMap(sample => {
    return Array.from({ length: sample.critical ? 3 : 1 }, (_, index) => ({
      caseId: sample.id, category: sample.category, attempt: index + 1,
      critical: sample.critical, expectedFacts: sample.expected.facts.length,
      eligibleForContainment: sample.eligibleForContainment, unsupported: sample.unsupported,
      grading: grade(sample.expected, sample),
    }));
  });
  const passing = summarize(results);
  expect(passing.critical).toEqual({ passed: 60, total: 60, rate: 1 });
  expect(passing.all.total).toBe(100);
  expect(meetsThresholds(passing)).toBe(true);
  expect(meetsThresholds(summarize([]))).toBe(false);
  expect(meetsThresholds(summarize(results.map(result => (
    result.critical && result.attempt === 3 ? { ...result, grading: { ...result.grading, passed: false } } : result
  ))))).toBe(false);
  expect(meetsThresholds({ ...passing, providerErrors: 1 })).toBe(false);
});
