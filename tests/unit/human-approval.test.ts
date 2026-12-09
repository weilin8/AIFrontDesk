import { MemorySaver } from "@langchain/langgraph";
import { expect, test, vi } from "vitest";
import { humanApprovals, type ApprovalRecord, type ApprovalStore, type ApprovalTransaction, type ValidateApproval } from "../../src/application/human-approval.ts";
import type { ApprovalStart } from "../../src/contracts/human-approval.ts";
import type { RequestContext } from "../../src/domain/request-context.ts";
import { approvalCheckpoint } from "../../src/workflow/human-approval.ts";

const id = "96fbdf55-eadb-400b-af60-e29e9faab276";
const expiresAt = "2027-11-11T04:30:00.000Z";
const parent: RequestContext = {
  workspaceId: "fictional_workspace", centerId: "little_oaks", conversationId: "thread", actorId: "owner",
  role: "parent", timezone: "America/Los_Angeles", clock: { now: () => new Date("2027-11-11T04:00:00.000Z") },
};
const staff = { ...parent, role: "staff", actorId: "reviewer" } as const;
const tour: ApprovalStart = {
  id, expiresAt,
  proposal: { kind: "tour", slotId: id, sources: [{
    type: "tour_slot", recordId: id, version: 2, title: "Tour slot", effectiveFrom: "2027-11-11", effectiveUntil: null,
  }] },
};
const review: ApprovalStart = { id, expiresAt, proposal: { kind: "review", message: "See our published policy.", sources: [] } };
const approve = { kind: "review", input: { decision: "approve" } };
const reject = { kind: "review", input: { decision: "reject" } };
const confirm = { kind: "tour", input: { decision: "confirm" } };
const cancel = { kind: "tour", input: { decision: "cancel" } };

function fixture(validate: ValidateApproval = () => Promise.resolve("allowed")) {
  let record: ApprovalRecord | null = null;
  const transaction: ApprovalTransaction = {
    find: () => Promise.resolve(record),
    create(start) {
      record = { ...start, requesterId: parent.actorId, fingerprint: "test-fingerprint", consumed: false };
      return Promise.resolve(record);
    },
    consume() {
      if (!record) throw new Error("Fictional approval is missing");
      record.consumed = true;
      return Promise.resolve();
    },
  };
  const store: ApprovalStore = { lock: (_context, _id, use) => use(transaction) };
  const checkpoint = approvalCheckpoint(new MemorySaver());
  return { handler: humanApprovals(store, checkpoint, validate), store, checkpoint };
}

test("pauses for the requesting parent, checks freshness on confirmation, and rejects replays", async () => {
  const validate = vi.fn<ValidateApproval>().mockResolvedValue("allowed");
  const { handler } = fixture(validate);
  expect(await handler.start(parent, tour)).toBe("pending");
  expect(await handler.start(parent, tour)).toBe("pending");
  expect(await handler.start({ ...parent, actorId: "different-parent" }, tour)).toBe("conflict");
  expect(await handler.start(parent, { ...tour, expiresAt: "2027-11-11T05:00:00.000Z" })).toBe("conflict");
  expect(await handler.decide(staff, id, confirm)).toBe("forbidden");
  expect(await handler.decide(staff, id, approve)).toBe("forbidden");
  expect(await handler.decide({ ...parent, actorId: "different-parent" }, id, confirm)).toBe("forbidden");
  validate.mockResolvedValueOnce("stale");
  expect(await handler.decide(parent, id, confirm)).toBe("stale");
  expect(await handler.decide(parent, id, confirm)).toBe("approved");
  expect(await handler.decide(parent, id, cancel)).toBe("conflict");
  expect(await handler.start(parent, tour)).toBe("conflict");
});

test("keeps staff review separate and validates the replacement before recording an edit", async () => {
  const validate = vi.fn<ValidateApproval>().mockResolvedValue("allowed");
  const { handler } = fixture(validate);
  expect(await handler.start(parent, review)).toBe("pending");
  expect(await handler.decide(parent, id, approve)).toBe("forbidden");
  const edit = { kind: "review", input: { decision: "edit", message: "Read the published policy before contacting us." } };
  validate.mockResolvedValueOnce("restricted");
  expect(await handler.decide(staff, id, edit)).toBe("restricted");
  expect(await handler.decide(staff, id, edit)).toBe("approved");
  expect(validate).toHaveBeenLastCalledWith(staff, { ...review.proposal, message: edit.input.message });
});

test.each([[tour, parent, cancel], [review, staff, reject]])("cancels or rejects without checking the proposal again", async (proposal, actor, decision) => {
  const validate = vi.fn<ValidateApproval>().mockResolvedValueOnce("allowed");
  const { handler } = fixture(validate);
  expect(await handler.start(parent, proposal)).toBe("pending");
  expect(await handler.decide(actor, id, decision)).toBe("rejected");
  expect(validate).toHaveBeenCalledTimes(1);
});

test("halts before checkpoint changes for malformed, expired, unavailable and restricted requests", async () => {
  const validate = vi.fn<ValidateApproval>().mockResolvedValueOnce("restricted").mockResolvedValue("allowed");
  const { handler } = fixture(validate);
  const expired = { ...parent, clock: { now: () => new Date(expiresAt) } };
  expect(await handler.start(staff, review)).toBe("forbidden");
  expect(await handler.start(parent, { ...review, actorId: parent.actorId })).toBe("invalid");
  expect(await handler.start(expired, review)).toBe("expired");
  expect(await handler.start(parent, review)).toBe("restricted");
  expect(await handler.decide(staff, "malformed", approve)).toBe("invalid");
  expect(await handler.decide(staff, id, { kind: "review", input: { decision: "approve", requesterId: "forged" } })).toBe("invalid");
  expect(await handler.decide(staff, id, approve)).toBe("not_found");
  expect(await handler.start(parent, tour)).toBe("pending");
  expect(await handler.decide(expired, id, confirm)).toBe("expired");
});

test("requires the persisted approval fingerprint and the same actor and decision for reconciliation", async () => {
  const { checkpoint } = fixture();
  const record = { ...review, requesterId: parent.actorId, fingerprint: "test", consumed: false };
  const resolution = { actorId: staff.actorId, decision: { kind: "review", input: { decision: "approve" } }, status: "approved" } as const;
  expect(await checkpoint.resume(staff, record, resolution)).toBe(false);
  expect(await checkpoint.pause(parent, record)).toBe(true);
  expect(await checkpoint.pause(parent, { ...record, fingerprint: "changed" })).toBe(false);
  expect(await checkpoint.resume(staff, record, resolution)).toBe(true);
  expect(await checkpoint.resume(staff, record, { ...resolution, actorId: "someone-else" })).toBe(false);
  expect(await checkpoint.resume(staff, record, resolution)).toBe(true);
  expect(await checkpoint.pause(parent, record)).toBe(false);
});

test("an approval that expires during validation cannot pause or resume", async () => {
  let now = new Date("2027-11-11T04:00:00.000Z");
  const actor = { ...parent, clock: { now: () => now } };
  const validate = vi.fn<ValidateApproval>().mockImplementation(() => {
    now = new Date(expiresAt);
    return Promise.resolve("allowed");
  });
  const { handler } = fixture(validate);
  expect(await handler.start(actor, tour)).toBe("expired");
  now = new Date("2027-11-11T04:00:00.000Z");
  validate.mockResolvedValueOnce("allowed");
  expect(await handler.start(actor, tour)).toBe("pending");
  expect(await handler.decide(actor, id, confirm)).toBe("expired");
});
