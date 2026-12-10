import { expect, test } from "vitest";
import { agentResponse, apiError, approvalDecision, chatInput, conversationResponse, parentConfirmation, policyPublish, replayInput, resourceParams, reviewListQuery } from "../../src/contracts/api.ts";
import { sourceRef } from "../../src/contracts/sources.ts";
import { bookingReceipt, readToolData, readToolInput, toolResult } from "../../src/contracts/tools.ts";
import { sameScope } from "../../src/domain/authorization/scope.ts";
import { GET } from "../../app/api/health/route.ts";

const id = "cd167095-dc88-4456-9fd9-a99728eaf554";
const date = "2027-11-11";
const instant = "2027-11-11T17:00:00.000Z";
const source = { type: "policy", recordId: id, version: 1, title: "Calendar", effectiveFrom: date, effectiveUntil: null };
const reply = { message: "Fictional response", intent: "closure", risk: "routine", sources: [source], reasonCode: "covered" };

test("model tools receive date and domain inputs only", () => {
  expect(readToolInput.policySearch.safeParse({ onDate: date, topic: "closures" }).success).toBe(true);
  expect(readToolInput.tuition.safeParse({ onDate: date, program: "infant" }).success).toBe(true);
  for (const schema of Object.values(readToolInput)) {
    const candidate = { onDate: date, ...(schema === readToolInput.policySearch && { topic: "closures" }), ...(schema === readToolInput.tuition && { program: "infant" }) };
    expect(schema.safeParse(candidate).success).toBe(true);
    expect(schema.safeParse({ ...candidate, workspaceId: id }).success).toBe(false);
    expect(schema.safeParse({ ...candidate, onDate: "2027-02-30" }).success).toBe(false);
  }
});

test("source references require a version and a nonempty effective interval", () => {
  expect(sourceRef.safeParse(source).success).toBe(true);
  expect(sourceRef.safeParse({ ...source, effectiveUntil: date }).success).toBe(false);
  expect(sourceRef.safeParse({ ...source, effectiveUntil: "2027-11-12" }).success).toBe(true);
  expect(sourceRef.safeParse({ ...source, version: 0 }).success).toBe(false);
});

test("success requires authoritative evidence and errors cannot masquerade as facts", () => {
  const schema = toolResult(readToolData.tuition);
  const success = { status: "ok", data: { amountInCents: 125000, currency: "USD", interval: "month" }, sources: [source], observedAt: instant };
  expect(schema.safeParse(success).success).toBe(true);
  expect(schema.safeParse({ ...success, sources: [] }).success).toBe(false);
  expect(schema.safeParse({ ...success, status: "not_found" }).success).toBe(false);
  expect(schema.safeParse({ status: "not_found", sources: [], observedAt: instant }).success).toBe(true);
});

test("approval and confirmation are separate strict actions", () => {
  expect(parentConfirmation.safeParse({ decision: "confirm" }).success).toBe(true);
  expect(parentConfirmation.safeParse({ decision: "approve" }).success).toBe(false);
  expect(approvalDecision.safeParse({ decision: "confirm" }).success).toBe(false);
  expect(approvalDecision.safeParse({ decision: "edit", message: "Review response" }).success).toBe(true);
  expect(approvalDecision.safeParse({ decision: "edit" }).success).toBe(false);
  expect(approvalDecision.safeParse({ decision: "reject", actorId: id }).success).toBe(false);
});

test("pending actions and completed bookings have distinct required fields", () => {
  const receipt = { bookingId: id, slotId: id, startsAt: instant, timeZone: "America/Los_Angeles" };
  expect(bookingReceipt.safeParse(receipt).success).toBe(true);
  expect(agentResponse.safeParse({ ...reply, outcome: "action_completed", receipt }).success).toBe(true);
  expect(agentResponse.safeParse({ ...reply, outcome: "action_completed" }).success).toBe(false);
  expect(agentResponse.safeParse({ ...reply, outcome: "staff_review_pending", pendingActionId: id }).success).toBe(true);
  expect(agentResponse.safeParse({ ...reply, outcome: "staff_review_pending", receipt }).success).toBe(false);
  expect(agentResponse.safeParse({ ...reply, outcome: "answered", sources: [] }).success).toBe(false);
  expect(conversationResponse.safeParse({ conversationId: id, turns: [{ role: "parent", exchangeId: id, message: "Hours?" }], latestResponse: { message: reply.message, outcome: "answered" } }).success).toBe(true);
});

test("publishing requires a version and valid effective dates", () => {
  const publish = { expectedVersion: 0, title: "Policy", content: "Synthetic policy", audience: "all", effectiveFrom: date, effectiveUntil: null };
  expect(policyPublish.safeParse(publish).success).toBe(true);
  expect(policyPublish.safeParse({ ...publish, effectiveUntil: date }).success).toBe(false);
  expect(policyPublish.safeParse({ ...publish, effectiveUntil: "2027-11-12" }).success).toBe(true);
  expect(policyPublish.safeParse({ ...publish, expectedVersion: -1 }).success).toBe(false);
});

test("request DTOs accept only the expected public fields", () => {
  expect(chatInput.safeParse({ conversationId: id, message: "Hours?" }).success).toBe(true);
  expect(chatInput.safeParse({ message: "Hours?", role: "staff" }).success).toBe(false);
  expect(chatInput.safeParse({ message: " " }).success).toBe(false);
  expect(replayInput.safeParse({}).success).toBe(true);
  expect(replayInput.safeParse({ execute: true }).success).toBe(false);
  expect(reviewListQuery.safeParse({ status: "pending", cursor: id }).success).toBe(true);
  expect(resourceParams.safeParse({ id: "first" }).success).toBe(false);
  expect(apiError.safeParse({ code: "conflict", requestId: id }).success).toBe(true);
});

test("workspace and center must both match for a scoped resource", () => {
  const scope = { workspaceId: "demo-alpha", centerId: "little-oaks" };
  expect(sameScope(scope, scope)).toBe(true);
  expect(sameScope(scope, { ...scope, workspaceId: "demo-beta" })).toBe(false);
  expect(sameScope(scope, { ...scope, centerId: "other-center" })).toBe(false);
});

test("health returns only a cache-free liveness indicator", async () => {
  const response = GET();
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ status: "ok" });
});
