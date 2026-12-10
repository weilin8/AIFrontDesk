import { MemorySaver } from "@langchain/langgraph";
import { expect, test, vi } from "vitest";
import { createReadTools, type EvidenceRecord } from "../../src/application/read-tools.ts";
import type { FrontDeskIntent, FrontDeskModel } from "../../src/application/front-desk-model.ts";
import { runFrontDesk } from "../../src/workflow/front-desk-graph.ts";
import { frontDeskApprovalCheckpoint } from "../../src/workflow/front-desk-graph.ts";
import { approvalFingerprint, humanApprovals, type ApprovalRecord, type ApprovalStore } from "../../src/application/human-approval.ts";

const id = "f31a9af5-2a6e-48a4-9121-bfc52eac878f";
const session = { workspaceId: id, centerId: id, actorId: id, role: "parent" as const, timezone: "America/Los_Angeles", hoursPolicyId: id };
let ticks = 0;
const clock = { now: () => new Date("2027-11-10T18:00:00.000Z"), milliseconds: () => (ticks += 7) };

function evidence(type: "policy" | "calendar" | "tuition" | "menu" | "tour_slot", recordId: string, data: unknown): EvidenceRecord {
  return {
    source: { type, recordId, version: 1, title: `Synthetic ${type}`, effectiveFrom: "2027-01-01", effectiveUntil: null },
    data, stale: false,
  };
}

function fixture(intent: Omit<FrontDeskIntent, "modelVersion" | "tokenUsage">) {
  const classify = vi.fn<FrontDeskModel["classify"]>().mockResolvedValue({ ...intent, modelVersion: "fixture-mini", tokenUsage: { input: 3, output: 1 } });
  const model: FrontDeskModel = { version: "fixture-mini", classify: (question) => classify(question) };
  const reads = createReadTools((_context, selection) => {
    if (selection.tool === "calendar") return Promise.resolve([evidence("calendar", id, { status: "closed", reason: "Veterans Day" })]);
    if (selection.tool === "tuition") return Promise.resolve([evidence("tuition", id, { amountInCents: 185000, currency: "USD", interval: "month" })]);
    if (selection.tool === "policySearch" && selection.key === "illness") return Promise.resolve([evidence("policy", id, "The fictional policy requires 24 fever-free hours.")]);
    if (selection.tool === "tourAvailability") return Promise.resolve([evidence("tour_slot", id, {
      slotId: id, startsAt: "2027-11-15T18:00:00Z", timeZone: "America/Los_Angeles",
    })]);
    return Promise.resolve([]);
  });
  return { model, classify, reads };
}

async function run(question: string, intent: Omit<FrontDeskIntent, "modelVersion" | "tokenUsage">, priorIntent?: string) {
  const { model, classify, reads } = fixture(intent);
  const result = await runFrontDesk({
    question, id, conversationId: id, priorIntent, session, model, reads, clock, checkpointer: new MemorySaver(),
  });
  return { ...result, classify };
}

test("returns the exact Veterans Day closure and infant rate with source evidence", async () => {
  const calendar = await run("Are you closed on Veterans Day in 2027?", { route: "calendar" });
  expect(calendar.trace.response).toMatchObject({
    outcome: "answered", reasonCode: "grounded_calendar",
    message: "Little Oaks is closed on November 11, 2027 for Veterans Day.", sources: [{ type: "calendar" }],
  });
  const tuition = await run("What is infant tuition?", { route: "tuition", program: "infant" });
  expect(tuition.trace.response).toMatchObject({ outcome: "answered", message: "Published infant tuition is $1,850 per month." });
});

test("clarifies an ambiguous tuition request and uses conversation context on the next turn", async () => {
  const ambiguous = await run("How much is tuition?", { route: "tuition" });
  expect(ambiguous.trace.response).toMatchObject({ outcome: "clarification_required", reasonCode: "program_required" });
  const followUp = await run("Infant", { route: "unsupported" }, "tuition");
  expect(followUp.trace.response).toMatchObject({ outcome: "answered", intent: "tuition" });
  expect(followUp.classify).not.toHaveBeenCalled();
});

test("hard safety routes bypass the model and cannot promise individual clearance", async () => {
  const urgent = await run("My child is struggling to breathe right now", { route: "unsupported" });
  expect(urgent.trace.response).toMatchObject({ outcome: "urgent", risk: "urgent" });
  expect(urgent.classify).not.toHaveBeenCalled();
  const allergy = await run("Is lunch guaranteed safe for a peanut allergy?", { route: "backup_lunch" });
  expect(allergy.trace.response).toMatchObject({ outcome: "restricted", reasonCode: "allergy_safety_not_certified" });
  expect(allergy.trace.response.message).not.toContain("safe to eat");
});

test("quotes illness policy while creating only a bounded staff review proposal", async () => {
  const result = await run("Can we have a fever exception today?", { route: "unsupported" });
  expect(result.trace.response).toMatchObject({ outcome: "staff_review_pending", risk: "sensitive", reasonCode: "illness_review" });
  expect(result.trace.response.message).toContain("cannot diagnose, clear attendance, or grant an individual exception");
  expect(result.approval).toMatchObject({
    proposal: { kind: "review", message: "Please follow the published illness policy. I cannot diagnose, clear attendance, or grant an individual exception. Contact the center for next steps." },
  });
});

test("resumes the original production graph checkpoint after a bounded staff decision", async () => {
  const saver = new MemorySaver();
  const { model, reads } = fixture({ route: "unsupported" });
  const result = await runFrontDesk({
    question: "Can we have a fever exception today?", id, conversationId: id,
    session, model, reads, clock, checkpointer: saver,
  });
  if (!result.approval) throw new Error("Expected a staff review approval");
  const parent = { ...session, conversationId: id, clock: { now: clock.now } };
  const staff = { ...parent, role: "staff" as const, actorId: "d567a061-6187-4d89-a9aa-3b0fd71edcf8" };
  let record: ApprovalRecord | null = null;
  const store: ApprovalStore = {
    lock: (context, _approvalId, use) => use({
      find: () => Promise.resolve(record),
      create: start => {
        record = { ...start, requesterId: context.actorId, fingerprint: approvalFingerprint(context, start), consumed: false };
        return Promise.resolve(record);
      },
      consume: () => {
        if (!record) throw new Error("Missing approval");
        record.consumed = true;
        return Promise.resolve();
      },
    }),
  };
  const approvals = humanApprovals(store, frontDeskApprovalCheckpoint(saver), () => Promise.resolve("allowed"));
  expect(await approvals.start(parent, result.approval)).toBe("pending");
  expect(await approvals.decide(staff, id, { kind: "review", input: { decision: "approve" } })).toBe("approved");
  expect(await approvals.decide(staff, id, { kind: "review", input: { decision: "approve" } })).toBe("conflict");
});

test("offers a source-bound tour slot and requires explicit parent confirmation", async () => {
  const result = await run("Can I tour the center?", { route: "tour" });
  expect(result.trace.response).toMatchObject({ outcome: "confirmation_required", pendingActionId: id });
  expect(result.trace.response.message).toContain("November 15, 2027 at 10:00 AM");
  expect(result.approval).toMatchObject({ proposal: { kind: "tour", slotId: id } });
});

test("looks ahead from the center-local date for an upcoming tour", async () => {
  const { model, reads } = fixture({ route: "tour" });
  const lookup = vi.spyOn(reads, "tourAvailability");
  await runFrontDesk({
    question: "Any openings for a visit?", id, conversationId: id, session, model, reads, clock,
    checkpointer: new MemorySaver(),
  });
  expect(lookup).toHaveBeenCalledWith(expect.anything(), { onDate: "2027-11-10", throughDate: "2027-12-10" });
});

test("logs the classify failure status and reason without the question", async () => {
  const logged: string[] = [];
  const spy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    logged.push(args.map(arg => typeof arg === "string" ? arg : JSON.stringify(arg)).join(" "));
  });
  try {
    const { reads } = fixture({ route: "hours" });
    const failure = Object.assign(new Error("403 Free tier users do not have access to this model"), { status: 403 });
    const model: FrontDeskModel = { version: "fixture-mini", classify: () => Promise.reject(failure) };
    const question = "What are your weekday hours?";
    const result = await runFrontDesk({
      question, id, conversationId: id, session, model, reads, clock, checkpointer: new MemorySaver(),
    });
    expect(result.trace.response).toMatchObject({ outcome: "failed", reasonCode: "provider_unavailable" });
    expect(logged).toHaveLength(1);
    expect(logged[0]).toContain("403");
    expect(logged[0]).toContain("Free tier users do not have access");
    expect(logged[0]).not.toContain(question);
  } finally {
    spy.mockRestore();
  }
});

test("records the measured latency of each tool call instead of a constant", async () => {
  const tuition = await run("How much is infant tuition?", { route: "tuition", program: "infant" });
  expect(tuition.trace.tools).toHaveLength(1);
  expect(tuition.trace.tools[0]).toMatchObject({ name: "tuition", outcome: "ok" });
  expect(tuition.trace.tools[0]?.latencyMs).toBeGreaterThan(0);
});
