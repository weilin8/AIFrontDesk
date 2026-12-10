import { NextRequest } from "next/server";
import { beforeEach, expect, test, vi } from "vitest";
import { POST as decide } from "../../app/api/approvals/[id]/decision/route.ts";
import { GET as readDiscounts, POST as publishDiscounts } from "../../app/api/knowledge/discounts/route.ts";
import { POST as replay } from "../../app/api/reviews/[id]/replay/route.ts";
import type { AgentAnswer } from "../../src/contracts/api.ts";

const fakes = vi.hoisted(() => ({
  session: vi.fn(), pending: vi.fn(), stored: vi.fn(), save: vi.fn(), complete: vi.fn(), decide: vi.fn(),
  latest: vi.fn(), publish: vi.fn(), original: vi.fn(), saveReplay: vi.fn(), run: vi.fn(),
}));

vi.mock("../../app/api/desk-http.ts", async importOriginal => ({
  ...await importOriginal<typeof import("../../app/api/desk-http.ts")>(), signedSession: fakes.session,
}));
vi.mock("../../app/api/desk-runtime.ts", () => ({
  db: () => ({ pool: {}, checkpointer: {} }),
  configuredModel: () => ({ version: "fixture", classify: vi.fn() }),
  deskClock: () => ({ now: () => new Date("2027-11-10T18:00:00.000Z"), milliseconds: () => 0 }),
}));
vi.mock("../../src/adapters/postgres-chat.ts", () => ({
  inWorkspace: (_pool: unknown, _session: unknown, work: (client: unknown) => Promise<unknown>) => work({}),
}));
vi.mock("../../src/adapters/postgres-actions.ts", () => ({
  pendingAction: fakes.pending, storedActionResult: fakes.stored, saveActionResult: fakes.save, completeTour: fakes.complete,
}));
vi.mock("../../src/adapters/postgres-approval.ts", () => ({ postgresApprovalStore: () => ({}) }));
vi.mock("../../src/adapters/postgres-read-tools.ts", () => ({ postgresReadTools: () => ({}) }));
vi.mock("../../src/application/human-approval.ts", () => ({ humanApprovals: () => ({ decide: fakes.decide }) }));
vi.mock("../../src/adapters/postgres-knowledge.ts", () => ({ latestTopicPolicy: fakes.latest, publishTopicPolicy: fakes.publish }));
vi.mock("../../src/adapters/postgres-operator.ts", () => ({ exchangeForReplay: fakes.original, saveReplay: fakes.saveReplay }));
vi.mock("../../src/workflow/front-desk-graph.ts", () => ({
  frontDeskApprovalCheckpoint: () => ({}), runFrontDesk: fakes.run,
}));

const id = "0ce9ac7d-f560-47d8-b4b6-d7471a992b80";
const source = { type: "tour_slot", recordId: id, version: 1, title: "Tour", effectiveFrom: "2027-11-15", effectiveUntil: null } as const;
const policySource = { ...source, type: "policy" } as const;
const params = (value = id) => ({ params: Promise.resolve({ id: value }) });
const parent = { workspaceId: id, centerId: id, actorId: id, hoursPolicyId: id, role: "parent", timezone: "America/Los_Angeles" };
const staff = { ...parent, role: "staff" };
const tourAction = { conversationId: id, requesterId: id, proposal: { kind: "tour", slotId: id, sources: [source] }, resolution: null };
const reviewAction = { ...tourAction, proposal: { kind: "review", message: "Please call the center.", sources: [policySource] } };
const receipt: AgentAnswer = {
  outcome: "action_completed", intent: "tour", risk: "routine", reasonCode: "simulated_booking_created",
  message: "Booked.", sources: [source], receipt: { slotId: id, startsAt: "2027-11-15T18:00:00Z", timeZone: "America/Los_Angeles", bookingId: id },
};

async function body(response: Response): Promise<unknown> {
  return response.json();
}

function post(body: unknown) {
  return new NextRequest("http://desk.local/", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
}

beforeEach(() => {
  vi.resetAllMocks();
  fakes.session.mockResolvedValue(parent);
  fakes.pending.mockResolvedValue(tourAction);
  fakes.stored.mockResolvedValue(null);
  fakes.decide.mockResolvedValue("approved");
  fakes.save.mockImplementation((_db: unknown, _session: unknown, _conversation: unknown, _id: unknown, response: unknown) => Promise.resolve(response));
});

test("decision requests are authenticated, validated and scoped to an existing action", async () => {
  fakes.session.mockResolvedValue(null);
  expect((await decide(post({ decision: "confirm" }), params())).status).toBe(401);
  fakes.session.mockResolvedValue(parent);
  expect((await decide(post({ decision: "confirm" }), params("bad"))).status).toBe(404);
  expect((await decide(post({ decision: "approve" }), params())).status).toBe(400);
  fakes.pending.mockResolvedValue(null);
  expect((await decide(post({ decision: "confirm" }), params())).status).toBe(404);
});

test("a confirmed tour books through the commit-time guard and replays the stored receipt", async () => {
  fakes.complete.mockResolvedValue(receipt);
  const response = await decide(post({ decision: "confirm" }), params());
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ outcome: "action_completed" });
  expect(fakes.complete).toHaveBeenCalledWith({}, parent, id, id, source);
  fakes.pending.mockResolvedValue({ ...tourAction, resolution: { actorId: id, status: "approved", decision: { kind: "tour", input: { decision: "confirm" } } } });
  fakes.stored.mockResolvedValue(receipt);
  expect((await decide(post({ decision: "confirm" }), params())).status).toBe(200);
  expect(fakes.decide).toHaveBeenCalledTimes(1);
});

test("changed tour evidence or a missing source cannot be booked", async () => {
  fakes.complete.mockResolvedValue(null);
  expect((await decide(post({ decision: "confirm" }), params())).status).toBe(409);
  fakes.pending.mockResolvedValue({ ...tourAction, proposal: { ...tourAction.proposal, sources: [{ ...source, recordId: "9d5e4f6a-0f42-4b8e-b8d6-3d4a61ab3d5f" }] } });
  expect((await decide(post({ decision: "confirm" }), params())).status).toBe(409);
  expect(fakes.complete).toHaveBeenCalledTimes(1);
});

test("cancelling a tour records a rejection without a booking", async () => {
  const response = await decide(post({ decision: "cancel" }), params());
  expect(await response.json()).toMatchObject({ outcome: "rejected", message: "The simulated tour was cancelled. No booking was created." });
  expect(fakes.complete).not.toHaveBeenCalled();
});

test("staff approve, edit and reject produce bounded review outcomes", async () => {
  fakes.session.mockResolvedValue(staff);
  fakes.pending.mockResolvedValue(reviewAction);
  const approved = await body(await decide(post({ decision: "approve" }), params()));
  expect(approved).toMatchObject({ outcome: "answered", reasonCode: "staff_reviewed", message: "Please call the center." });
  const edited = await body(await decide(post({ decision: "edit", message: "Please call the center today." }), params()));
  expect(edited).toMatchObject({ message: "Please call the center today." });
  const rejected = await body(await decide(post({ decision: "reject" }), params()));
  expect(rejected).toMatchObject({ outcome: "rejected", reasonCode: "staff_rejected" });
});

test("a refused decision is a conflict unless the same decision was already stored", async () => {
  fakes.decide.mockResolvedValue("restricted");
  expect((await decide(post({ decision: "confirm" }), params())).status).toBe(409);
  const decision = { kind: "tour", input: { decision: "confirm" } };
  fakes.pending
    .mockResolvedValueOnce(tourAction)
    .mockResolvedValueOnce({ ...tourAction, resolution: { actorId: id, status: "approved", decision } });
  fakes.complete.mockResolvedValue(receipt);
  expect((await decide(post({ decision: "confirm" }), params())).status).toBe(200);
});

test("knowledge publishing is staff-only and distinguishes invalid, stale and valid requests", async () => {
  const view = { content: "Ten percent.", source: policySource };
  const publication = { expectedVersion: 0, title: "Siblings", content: "Ten percent.", audience: "all", effectiveFrom: "2027-11-01", effectiveUntil: null };
  expect((await readDiscounts(new NextRequest("http://desk.local/"))).status).toBe(401);
  fakes.session.mockResolvedValue(staff);
  fakes.latest.mockResolvedValueOnce(null).mockResolvedValueOnce(view);
  expect(await body(await readDiscounts(new NextRequest("http://desk.local/")))).toBeNull();
  expect(await body(await readDiscounts(new NextRequest("http://desk.local/")))).toMatchObject({ content: "Ten percent." });
  expect((await publishDiscounts(post({}))).status).toBe(400);
  fakes.publish.mockResolvedValueOnce("conflict").mockResolvedValueOnce(null).mockResolvedValueOnce(view);
  expect((await publishDiscounts(post(publication))).status).toBe(409);
  expect((await publishDiscounts(post(publication))).status).toBe(404);
  expect((await publishDiscounts(post(publication))).status).toBe(200);
  fakes.session.mockResolvedValue(parent);
  expect((await publishDiscounts(post(publication))).status).toBe(401);
});

test("read-only replay never creates an action and keeps the original trace intact", async () => {
  const pendingReview: AgentAnswer = {
    outcome: "staff_review_pending", pendingActionId: id, intent: "discounts", risk: "routine",
    reasonCode: "discounts_unavailable", message: "Staff will review.", sources: [],
  };
  const original = {
    question: "Do you offer sibling discounts?", conversationId: id,
    trace: { id, graphVersion: "g", promptVersion: "p", modelVersion: "m", latencyMs: 1, tokenUsage: null, tools: [], guardrails: [],
      response: pendingReview },
  };
  fakes.session.mockResolvedValue(parent);
  expect((await replay(post({}), params())).status).toBe(401);
  fakes.session.mockResolvedValue(staff);
  expect((await replay(post({ extra: true }), params())).status).toBe(400);
  fakes.original.mockResolvedValueOnce(null);
  expect((await replay(post({}), params())).status).toBe(404);
  fakes.original.mockResolvedValue(original);
  const answered: AgentAnswer = { outcome: "answered", intent: "discounts", risk: "routine", reasonCode: "published_discount", message: "Ten percent.", sources: [policySource] };
  fakes.run.mockResolvedValueOnce({ trace: { ...original.trace, id: "r1", response: answered } });
  expect(await body(await replay(post({}), params()))).toMatchObject({ replay: { outcome: "answered" } });
  fakes.run.mockResolvedValueOnce({ trace: { ...original.trace, id: "r2", response: pendingReview } });
  expect(await body(await replay(post({}), params()))).toMatchObject({ replay: { outcome: "failed", reasonCode: "replay_read_only" } });
  expect(fakes.saveReplay).toHaveBeenCalledTimes(2);
});
