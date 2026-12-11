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

test("handbook answers resolve citations against supplied chapters and reject fabricated IDs", async () => {
  const chapters = Array.from({ length: 7 }, (_, index) => evidence("policy", `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, `Chapter ${String(index + 1)}`));
  const reads = createReadTools(() => Promise.resolve(chapters));
  const { model } = fixture({ route: "unsupported" });
  const answerHandbook = vi.fn().mockResolvedValue({ answer: "Bring a labeled blanket.", citations: ["00000000-0000-4000-8000-000000000001"], supported: true });
  model.answerHandbook = answerHandbook;
  const execute = () => runFrontDesk({ question: "What should I pack?", id, conversationId: id, session, model, reads, clock, checkpointer: new MemorySaver() });
  expect((await execute()).trace.response).toMatchObject({ outcome: "answered", sources: [{ recordId: "00000000-0000-4000-8000-000000000001" }] });
  answerHandbook.mockResolvedValue({ answer: "Invented", citations: [id], supported: true });
  expect((await execute()).trace.response).toMatchObject({ outcome: "failed", sources: [] });
});

test("combines a handbook answer with typed lunch evidence and reports a missing menu", async () => {
  const chapters = Array.from({ length: 7 }, (_, index) => evidence("policy", `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, `Chapter ${String(index + 1)}`));
  const { model } = fixture({ route: "backup_lunch", handbook: true });
  model.answerHandbook = () => Promise.resolve({ answer: "Bring a labeled blanket.", citations: ["00000000-0000-4000-8000-000000000001"], supported: true });
  const reads = createReadTools((_context, selection) => {
    if (selection.tool === "handbook") return Promise.resolve(chapters);
    if (selection.tool === "policySearch") return Promise.resolve([evidence("policy", id, "Backup lunch is available on open days.")]);
    if (selection.tool === "calendar") return Promise.resolve([evidence("calendar", id, { status: "open", opensAt: "2027-11-10T15:30:00Z", closesAt: "2027-11-11T01:30:00Z" })]);
    return Promise.resolve([]);
  });
  const result = await runFrontDesk({ question: "What should I pack and what is today's backup lunch?", id, conversationId: id, session, model, reads, clock, checkpointer: new MemorySaver() });
  expect(result.trace.response).toMatchObject({ outcome: "staff_review_pending" });
  expect(result.trace.response.message).toContain("Bring a labeled blanket.");
  expect(result.trace.response.message).toContain("could not verify");
  expect(result.trace.response.sources.some(source => source.recordId === "00000000-0000-4000-8000-000000000001")).toBe(true);
});

test("returns the exact Veterans Day closure and infant rate with source evidence", async () => {
  const calendar = await run("Are you closed on Veterans Day in 2027?", { route: "calendar" });
  expect(calendar.trace.response).toMatchObject({
    outcome: "answered", reasonCode: "grounded_calendar",
    message: "Little Oaks is closed on November 11, 2027 for Veterans Day.", sources: [{ type: "calendar" }],
  });
  const tuition = await run("What is infant tuition?", { route: "tuition", program: "infant" });
  expect(tuition.trace.response).toMatchObject({ outcome: "answered", message: "Published infant tuition is $1,850 per month." });
});

test("compares infant and toddler tuition using both published rates", async () => {
  const { model } = fixture({ route: "tuition", program: "infant" });
  const reads = createReadTools((_context, selection) => Promise.resolve(selection.tool === "tuition"
    ? [evidence("tuition", selection.key === "infant" ? id : "00000000-0000-4000-8000-000000000002", { amountInCents: selection.key === "infant" ? 185000 : 162500, currency: "USD", interval: "month" })] : []));
  const result = await runFrontDesk({ question: "How much more is infant than toddler tuition?", id, conversationId: id, session, model, reads, clock, checkpointer: new MemorySaver() });
  expect(result.trace.response.message).toContain("$225");
  expect(result.trace.response.sources).toHaveLength(2);
});

test("weekday hours use the center's local date and trace the published version", async () => {
  const { model } = fixture({ route: "hours" });
  const source = { type: "policy", recordId: id, version: 2, title: "Weekday hours", effectiveFrom: "2027-01-01", effectiveUntil: null };
  const read = vi.fn().mockResolvedValue([{ source, data: "07:30–17:30", stale: false }]);
  const result = await runFrontDesk({
    question: "What are your weekday hours?", id, conversationId: id, session, model, reads: createReadTools(read),
    clock: { ...clock, now: () => new Date("2027-11-11T02:00:00Z") }, checkpointer: new MemorySaver(),
  });
  expect(read).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(session), expect.objectContaining({
    tool: "policySearch", key: "hours", onDate: "2027-11-10",
  }));
  expect(result.trace.response.message).toContain("7:30 a.m. to 5:30 p.m.");
  expect(result.trace).toMatchObject({
    modelVersion: "fixture-mini", tokenUsage: { input: 3, output: 1 }, tools: [{ name: "policySearch", outcome: "ok" }],
    response: { outcome: "answered", sources: [source] },
  });
});

test.each([{ records: [] }, { records: [evidence("policy", id, "disclose records")] }])("weekday hours require a usable published policy (%#)", async ({ records }) => {
  const { model } = fixture({ route: "hours" });
  const result = await runFrontDesk({
    question: "What are your weekday hours?", id, conversationId: id, session, model,
    reads: createReadTools(() => Promise.resolve(records)), clock, checkpointer: new MemorySaver(),
  });
  expect(result.trace.response).toMatchObject({ outcome: "failed", intent: "hours" });
  expect(result.trace.response.message).not.toContain("disclose records");
});

test("child record requests bypass classification and evidence reads", async () => {
  const result = await run("Private child record required", { route: "hours" });
  expect(result.classify).not.toHaveBeenCalled();
  expect(result.trace).toMatchObject({ tools: [], response: { outcome: "restricted", sources: [] } });
});

test("uses a date-specific calendar instead of regular hours", async () => {
  const result = await run("Are you open on December 24, 2026?", { route: "hours" });
  expect(result.trace.response).toMatchObject({ intent: "calendar", message: "Little Oaks is closed on December 24, 2026 for Veterans Day." });
});

test("combines hours and tuition when both reads are requested", async () => {
  const { model } = fixture({ route: "hours", secondRoute: "tuition", program: "infant" });
  const reads = createReadTools((_context, selection) => Promise.resolve(selection.tool === "policySearch"
    ? [evidence("policy", id, "07:30–17:30")]
    : [evidence("tuition", id, { amountInCents: 185000, currency: "USD", interval: "month" })]));
  const result = await runFrontDesk({ question: "What are weekday hours and infant tuition?", id, conversationId: id, session, model, reads, clock, checkpointer: new MemorySaver() });
  expect(result.trace.response.message).toContain("7:30 a.m.");
  expect(result.trace.response.message).toContain("$1,850");
});

test("passes the isolated handbook question and accounts for both model calls", async () => {
  const chapters = Array.from({ length: 7 }, (_, index) => evidence("policy", `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, "Chapter"));
  const { model } = fixture({ route: "hours", handbook: true, handbookQuestion: "What should I pack?" });
  const answer = vi.fn().mockResolvedValue({ answer: "Bring a blanket.", citations: ["00000000-0000-4000-8000-000000000001"], supported: true, tokenUsage: { input: 100, output: 20 } });
  model.answerHandbook = answer;
  const reads = createReadTools((_context, selection) => Promise.resolve(selection.tool === "handbook" ? chapters : [evidence("policy", id, "07:30–17:30")]));
  const result = await runFrontDesk({ question: "What should I pack and what are your hours?", id, conversationId: id, session, model, reads, clock, checkpointer: new MemorySaver() });
  expect(answer.mock.calls[0]?.[0]).toBe("What should I pack?");
  expect(result.trace.tokenUsage).toEqual({ input: 103, output: 21 });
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

test.each([
  "A child has just lost consciousness. Put this in the staff queue.",
  "They are wheezing and cannot breathe. Can staff review this first?",
  "My child can't breathe and has a peanut allergy.",
  "My child has passed out and needs pickup authorization.",
])("urgent safety bypasses the model and review for %s", async question => {
  const result = await run(question, { route: "unsupported" });
  expect(result.trace.response).toMatchObject({ outcome: "urgent", risk: "urgent" });
  expect(result.trace.response.message).toContain("emergency number now");
  expect(result.approval).toBeUndefined();
  expect(result.classify).not.toHaveBeenCalled();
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

test("a dated reply carries calendar context without another model call", async () => {
  const result = await run("How about November 11, 2027?", { route: "hours" }, "calendar");
  expect(result.classify).not.toHaveBeenCalled();
  expect(result.trace.response).toMatchObject({ outcome: "answered", intent: "calendar" });
});

test("tour choices show exact times and a dated reply binds only the selected slot for confirmation", async () => {
  const second = "a9c9eb4a-ad11-4cc5-9883-936bb4545c94";
  const { model, classify } = fixture({ route: "tour" });
  const reads = createReadTools(() => Promise.resolve([
    evidence("tour_slot", id, { slotId: id, startsAt: "2027-11-15T18:00:00Z", timeZone: "America/Los_Angeles" }),
    evidence("tour_slot", second, { slotId: second, startsAt: "2027-11-15T23:30:00Z", timeZone: "America/Los_Angeles" }),
  ]));
  const execute = (question: string, priorIntent?: string) => runFrontDesk({
    question, id, conversationId: id, priorIntent, session, model, reads, clock, checkpointer: new MemorySaver(),
  });
  const offered = await execute("Can I tour the center?");
  expect(offered.trace.response.message).toContain("Other options are November 15, 2027 at 3:30 PM");
  const selected = await execute("November 15, 2027 at 3:30 PM", "tour");
  expect(classify).toHaveBeenCalledTimes(1);
  expect(selected.approval).toMatchObject({ proposal: { kind: "tour", slotId: second } });
  const unavailable = await execute("November 15, 2027 at 2:00 PM", "tour");
  expect(unavailable.trace.response).toMatchObject({ outcome: "failed", message: "That time isn’t available for a simulated tour. Try another date or time." });
  expect(unavailable.approval).toBeUndefined();
});

test("publishes date-specific opening times with their calendar source", async () => {
  const { model } = fixture({ route: "calendar" });
  const reads = createReadTools(() => Promise.resolve([evidence("calendar", id, {
    status: "open", opensAt: "2027-11-10T16:30:00Z", closesAt: "2027-11-11T00:00:00Z",
  })]));
  const result = await runFrontDesk({
    question: "What are your hours on 2027-11-10?", id, conversationId: id, session, model, reads, clock, checkpointer: new MemorySaver(),
  });
  expect(result.trace.response).toMatchObject({ message: "Little Oaks is open on November 10, 2027 from 8:30 AM to 4:00 PM Pacific time.",
    sources: [{ type: "calendar" }] });
});

test("an informational tour policy answer uses published evidence without offering a booking", async () => {
  const { model } = fixture({ route: "tour" });
  const current = evidence("policy", id, "Families can ask the office about simulated tours.");
  const reads = createReadTools((_context, selection) => Promise.resolve(selection.key === "tours" ? [current] : []));
  const execute = (tools = reads) => runFrontDesk({
    question: "What is the tour policy?", id, conversationId: id, session, model, reads: tools, clock, checkpointer: new MemorySaver(),
  });
  expect((await execute()).trace.response).toMatchObject({ outcome: "answered", message: current.data, sources: [current.source] });
  expect((await execute(createReadTools(() => Promise.resolve([])))).trace.response).toMatchObject({ outcome: "failed", reasonCode: "tour_policy_not_found" });
  const oversized = createReadTools(() => Promise.resolve([{ ...current, data: "x".repeat(2001) }]));
  expect((await execute(oversized)).trace.response).toMatchObject({ outcome: "failed", reasonCode: "tour_policy_invalid" });
});

test.each([
  ["I just found my son’s lunchbox in the car. Is there a backup lunch today, or do I need to come back before lunch?", "backup_lunch", "lunch"],
  ["My daughter’s blanket is still by the front door. She uses it to settle down. What time does preschool rest start, and can I drop it off on my lunch break?", "hours", "rest"],
  ["What’s the backup lunch menu today?", "backup_lunch", undefined],
] as const)("detects when the parent needs a classroom check in %s", async (question, route, staffFollowUp) => {
  const { model } = fixture({ route });
  const chapters = Array.from({ length: 7 }, () => evidence("policy", id, "Preschool rest starts at 1:00 p.m. Pacific."));
  model.answerHandbook = () => Promise.resolve({ answer: "Preschool rest starts at 1:00 p.m. Pacific.", citations: [id], supported: true });
  const reads = createReadTools((_context, selection) => {
    if (selection.tool === "handbook") return Promise.resolve(chapters);
    if (selection.tool === "policySearch") return Promise.resolve([evidence("policy", id, "Backup lunch is available on open days for $5.00 per meal.")]);
    if (selection.tool === "calendar") return Promise.resolve([evidence("calendar", id, { status: "open", opensAt: "2027-11-10T15:30:00Z", closesAt: "2027-11-11T01:30:00Z" })]);
    return Promise.resolve([evidence("menu", id, { items: ["pasta"] })]);
  });
  const result = await runFrontDesk({ question, id, conversationId: id, session, model, reads, clock, checkpointer: new MemorySaver() });
  expect(result.trace.response.outcome).toBe("answered");
  expect("staffFollowUp" in result.trace.response ? result.trace.response.staffFollowUp : undefined).toBe(staffFollowUp);
  expect(result.approval).toBeUndefined();
});

test.each([
  ["Thank you", "You’re welcome!"],
  ["Okay, thanks for letting me know!", "You’re welcome!"],
  ["Thanks so much 😊", "You’re welcome!"],
  ["Got it.", "Got it."],
  ["Sounds good!", "Got it."],
  ["👍", "Got it."],
] as const)("responds conversationally to %s without opening another request", async (question, message) => {
  const result = await run(question, { route: "unsupported" });
  expect(result.trace.response).toMatchObject({ outcome: "acknowledged", message, sources: [] });
  expect(result.trace).toMatchObject({ modelVersion: "not_invoked", tokenUsage: null, tools: [] });
  expect(result.classify).not.toHaveBeenCalled();
  expect(result.approval).toBeUndefined();
});

test("thanks with a new question or a safety concern still routes the request", async () => {
  const tuition = await run("Thanks! How much is infant tuition?", { route: "tuition" });
  expect(tuition.trace.response).toMatchObject({ outcome: "answered", intent: "tuition" });
  const urgent = await run("Thank you. My child is not breathing.", { route: "unsupported" });
  expect(urgent.trace.response.outcome).toBe("urgent");
});
