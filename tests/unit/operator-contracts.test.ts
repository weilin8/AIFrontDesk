import { expect, test } from "vitest";
import { traceResponse, reviewReplayResponse, metricsResponse, reviewDisposition } from "../../src/contracts/operator.ts";

const id = "00c18ff1-92ec-4927-8f84-9024b7dec322";
const response = { outcome: "failed", message: "Fictional response", intent: "unknown", risk: "routine", sources: [], reasonCode: "provider_timeout" };

test("trace schema accepts execution metadata and rejects arbitrary reasoning payloads", () => {
  const trace = {
    id, modelVersion: "model-v1", promptVersion: "prompt-v1", graphVersion: "graph-v1",
    response, latencyMs: 37, tokenUsage: null,
    tools: [{ name: "calendar", outcome: "unavailable", latencyMs: 11 }],
    guardrails: [{ name: "scope", passed: true }],
  };
  expect(traceResponse.safeParse(trace).success).toBe(true);
  expect(traceResponse.safeParse({ ...trace, hiddenReasoning: "private model data" }).success).toBe(false);
});

test("review and metric contracts identify staff verification, replay, and demo seed visibility", () => {
  expect(reviewReplayResponse.safeParse({
    originalTraceId: id, replayTraceId: "ad87a660-71bf-46fa-94bd-5eea1b0c337b", original: response, replay: response,
  }).success).toBe(true);
  expect(reviewReplayResponse.safeParse({
    originalTraceId: id, replayTraceId: id, original: response, replay: response,
  }).success).toBe(false);
  expect(reviewReplayResponse.safeParse({
    originalTraceId: id, replayTraceId: "ad87a660-71bf-46fa-94bd-5eea1b0c337b",
    original: response, replay: { ...response, outcome: "staff_review_pending", pendingActionId: id },
  }).success).toBe(false);
  expect(reviewDisposition.safeParse({ status: "resolved", replayTraceId: id }).success).toBe(true);
  expect(reviewDisposition.safeParse({ status: "resolved", replayTraceId: "invalid" }).success).toBe(false);
  expect(metricsResponse.safeParse({
    pendingReviews: 2, openGaps: 1,
    events: [{ topic: "tuition", outcome: "answered", count: 10, origin: "observed" }],
  }).success).toBe(true);
});
