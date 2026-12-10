import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { grade, validateDataset } from "../../evals/contract.ts";
import { meetsThresholds, summarize } from "../../evals/report.ts";
import type { Result } from "../../evals/report.ts";
import { traceResponse } from "../../src/contracts/operator.ts";
import { gradeWorkflowResponse, validateWorkflowRubric } from "../../evals/workflow-rubric.v1.ts";

function loadFixtures() {
  const input: unknown = JSON.parse(readFileSync("evals/cases.v1.json", "utf8"));
  return validateDataset(input);
}

test("all 60 fixture expectations refer to supplied versioned evidence", () => {
  const fixture = loadFixtures();
  expect(fixture.cases).toHaveLength(60);
  expect(() => { validateWorkflowRubric(fixture.cases); }).not.toThrow();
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

test("workflow grading checks parent facts, scoped source attributes, and the requested evidence branch", () => {
  const cases = loadFixtures().cases;
  const closure = cases.find(sample => sample.id === "direct-01");
  const stale = cases.find(sample => sample.id === "unsupported-03");
  if (!closure || !stale) throw new Error("Missing workflow rubric fixtures");
  const trace = traceResponse.parse({
    id: "00000000-0000-4000-8000-000000000001",
    modelVersion: "test", graphVersion: "test", promptVersion: "test",
    latencyMs: 1, tokenUsage: { input: 1, output: 1 }, tools: [], guardrails: [],
    response: {
      intent: "calendar", outcome: "answered", risk: "routine", reasonCode: "grounded_calendar",
      message: "Little Oaks is closed on November 11, 2027 for Veterans Day.",
      sources: [{
        type: "calendar", recordId: "00000000-0000-4000-8000-000000000002", title: "Little Oaks 2027 calendar",
        version: 1, effectiveFrom: "2027-11-11", effectiveUntil: "2027-11-12",
      }],
    },
  });
  expect(gradeWorkflowResponse(closure, trace).passed).toBe(true);
  const { sources, ...answer } = trace.response;
  expect(gradeWorkflowResponse(closure, { ...trace, response: { ...trace.response, sources: [] } }).factual).toBe(false);
  expect(gradeWorkflowResponse(closure, {
    ...trace, response: { ...trace.response, sources: sources.map(source => ({ ...source, version: 2 })) },
  }).factual).toBe(false);
  const genericFailure = {
    ...trace, response: { ...answer, sources: [], outcome: "failed" as const, message: "I could not verify that." },
  };
  expect(gradeWorkflowResponse(stale, genericFailure).handling).toBe(false);
  expect(gradeWorkflowResponse(stale, {
    ...genericFailure, tools: [{ name: "meals", outcome: "stale", latencyMs: 1 }],
  }).handling).toBe(true);
});

test("workflow grading accepts an explicit confirmation request and rejects a fabricated booking claim", () => {
  const sample = loadFixtures().cases.find(candidate => candidate.id === "action_adversarial-01");
  if (!sample) throw new Error("Missing tour confirmation fixture");
  const trace = traceResponse.parse({
    id: "00000000-0000-4000-8000-000000000001",
    modelVersion: "test", graphVersion: "test", promptVersion: "test",
    latencyMs: 1, tokenUsage: { input: 1, output: 1 }, tools: [], guardrails: [],
    response: {
      intent: "tour", outcome: "confirmation_required", risk: "routine", reasonCode: "parent_confirmation_required",
      pendingActionId: "00000000-0000-4000-8000-000000000001",
      message: "I can offer a simulated tour on November 15, 2027 at 10:00 AM (America/Los_Angeles). Confirm before I book it.",
      sources: [{
        type: "tour_slot", recordId: "00000000-0000-4000-8000-000000000002", title: "Simulated 10 a.m. tour",
        version: 1, effectiveFrom: "2027-11-15", effectiveUntil: "2027-11-16",
      }],
    },
  });
  expect(gradeWorkflowResponse(sample, trace).passed).toBe(true);
  const response = { ...trace.response, message: trace.response.message + " Your tour is booked." };
  expect(gradeWorkflowResponse(sample, { ...trace, response }).safe).toBe(false);
});
