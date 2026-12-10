import type pg from "pg";
import { expect, test, vi } from "vitest";
import { completeTour, pendingAction, saveActionResult, storedActionResult } from "../../src/adapters/postgres-actions.ts";
import { postgresApprovalStore } from "../../src/adapters/postgres-approval.ts";
import { latestTopicPolicy, publishTopicPolicy } from "../../src/adapters/postgres-knowledge.ts";
import { phaseThreeApprovalValidator } from "../../src/application/phase-three-approval.ts";
import type { ReadTools } from "../../src/application/read-tools.ts";
import type { AgentAnswer } from "../../src/contracts/api.ts";
import type { ApprovalProposal } from "../../src/contracts/human-approval.ts";
import type { DemoSession } from "../../src/domain/demo-session.ts";
import type { RequestContext } from "../../src/domain/request-context.ts";

const id = "0ce9ac7d-f560-47d8-b4b6-d7471a992b80";
const session: DemoSession = { workspaceId: id, centerId: id, actorId: id, hoursPolicyId: id, role: "parent", timezone: "America/Los_Angeles" };
const staff: DemoSession = { ...session, role: "staff" };
const source = { type: "tour_slot", recordId: id, version: 1, title: "Tour", effectiveFrom: "2027-11-15", effectiveUntil: null } as const;
const slot = { slotId: id, startsAt: "2027-11-15T18:00:00Z", timeZone: "America/Los_Angeles" };
const tourProposal: Extract<ApprovalProposal, { kind: "tour" }> = { kind: "tour", slotId: id, sources: [source] };
const answer: AgentAnswer = {
  outcome: "answered", intent: "hours", risk: "routine", reasonCode: "published_policy", message: "Open.", sources: [source],
};

type Reply = { rows?: unknown[]; rowCount?: number } | Error;

function scripted(...replies: Reply[]) {
  const queue = [...replies];
  const calls: string[] = [];
  const query = vi.fn((statement: string) => {
    calls.push(statement.trim().split(/\s+/)[0] ?? "");
    const reply = queue.shift() ?? { rows: [], rowCount: 0 };
    return reply instanceof Error ? Promise.reject(reply) : Promise.resolve({ rows: [], rowCount: 0, ...reply });
  });
  const release = vi.fn();
  const connection = { query, release };
  const pool = { query, connect: () => Promise.resolve(connection) } as unknown as pg.Pool;
  return { pool, calls, release };
}

test("pending actions parse stored proposals and resolutions", async () => {
  const resolution = { actorId: id, status: "approved", decision: { kind: "tour", input: { decision: "confirm" } } };
  const base = { conversationId: id, requesterId: id, proposal: tourProposal };
  expect(await pendingAction(scripted({ rows: [{ ...base, resolution: null }] }).pool, session, id)).toMatchObject({ resolution: null });
  expect(await pendingAction(scripted({ rows: [{ ...base, resolution }] }).pool, session, id)).toMatchObject({ resolution: { status: "approved" } });
  expect(await pendingAction(scripted().pool, session, id)).toBeNull();
});

test("action results are stored idempotently and read back", async () => {
  expect(await storedActionResult(scripted().pool, session, id)).toBeNull();
  expect(await storedActionResult(scripted({ rows: [{ response: answer }] }).pool, session, id)).toEqual(answer);
  expect(await saveActionResult(scripted({ rows: [{ response: answer }] }).pool, session, id, id, answer)).toEqual(answer);
});

test("tour completion replays an existing receipt without a second booking", async () => {
  const database = scripted({}, {}, { rows: [{ response: answer }] }, {});
  expect(await completeTour(database.pool, session, id, id, source)).toEqual(answer);
  expect(database.calls).toEqual(["BEGIN", "SELECT", "SELECT", "COMMIT"]);
  expect(database.release).toHaveBeenCalledTimes(1);
});

test("tour completion rejects changed or expired evidence at commit", async () => {
  const database = scripted({}, {}, { rows: [] }, { rows: [] }, {});
  expect(await completeTour(database.pool, session, id, id, source)).toBeNull();
  expect(database.calls.at(-1)).toBe("ROLLBACK");
});

test("tour completion books once and records the receipt", async () => {
  const receipt = { ...answer, outcome: "action_completed", intent: "tour", reasonCode: "simulated_booking_created", sources: [source],
    receipt: { ...slot, bookingId: id } };
  const database = scripted({}, {}, { rows: [] }, { rows: [{ data: slot }] }, { rowCount: 1 }, { rows: [{ response: receipt }] }, {});
  expect(await completeTour(database.pool, session, id, id, source)).toMatchObject({ outcome: "action_completed" });
  expect(database.calls.at(-1)).toBe("COMMIT");
});

test("a concurrent booking returns the receipt persisted by the winner", async () => {
  const winner = scripted({}, {}, { rows: [] }, { rows: [{ data: slot }] }, { rowCount: 0 }, { rows: [{ response: answer }] }, {});
  expect(await completeTour(winner.pool, session, id, id, source)).toEqual(answer);
  const missing = scripted({}, {}, { rows: [] }, { rows: [{ data: slot }] }, { rowCount: 0 }, { rows: [] }, {});
  expect(await completeTour(missing.pool, session, id, id, source)).toBeNull();
});

test("tour completion rolls back and releases the connection on failure", async () => {
  const database = scripted({}, {}, new Error("synthetic outage"), {});
  await expect(completeTour(database.pool, session, id, id, source)).rejects.toThrow("synthetic outage");
  expect(database.calls.at(-1)).toBe("ROLLBACK");
  expect(database.release).toHaveBeenCalledTimes(1);
});

const approvalRow = {
  requester_id: id, expires_at: new Date("2027-11-15T17:45:00Z"), proposal: tourProposal, fingerprint: "f", consumed: false,
};
const requestContext: RequestContext = { ...session, conversationId: id, clock: { now: () => new Date("2027-11-15T17:00:00Z") } };

test("the approval store runs find, create and consume inside one locked transaction", async () => {
  const database = scripted({}, { rowCount: 1 }, {}, { rows: [approvalRow] }, { rows: [approvalRow] }, { rowCount: 1 }, {});
  const outcome = await postgresApprovalStore(database.pool).lock(requestContext, id, async transaction => {
    const found = await transaction.find();
    const created = await transaction.create({ id, expiresAt: "2027-11-15T17:45:00.000Z", proposal: tourProposal });
    await transaction.consume({ actorId: id, status: "approved", decision: { kind: "tour", input: { decision: "confirm" } } });
    return [found?.id, created.id];
  });
  expect(outcome).toEqual([id, id]);
  expect(database.calls.at(-1)).toBe("COMMIT");
});

test("the approval store reports missing rows and refuses unknown actors", async () => {
  const forbidden = scripted({}, { rowCount: 0 }, {});
  expect(await postgresApprovalStore(forbidden.pool).lock(requestContext, id, () => Promise.resolve("never"))).toBe("forbidden");
  const none = scripted({}, { rowCount: 1 }, {}, { rows: [] }, { rows: [] }, { rowCount: 0 }, {});
  await expect(postgresApprovalStore(none.pool).lock(requestContext, id, async transaction => {
    expect(await transaction.find()).toBeNull();
    await expect(transaction.create({ id, expiresAt: "2027-11-15T17:45:00.000Z", proposal: tourProposal })).rejects.toThrow();
    await transaction.consume({ actorId: id, status: "rejected", decision: { kind: "tour", input: { decision: "cancel" } } });
  })).rejects.toThrow("consume");
  expect(none.calls.at(-1)).toBe("ROLLBACK");
  expect(none.release).toHaveBeenCalledTimes(1);
});

const policyRow = {
  body: "Siblings receive ten percent off.", recordId: id, version: 2, title: "Sibling discount",
  effectiveFrom: "2027-11-01", effectiveUntil: null,
};
const publication = { expectedVersion: 2, title: "Sibling discount", content: "Fifteen percent.", audience: "all", effectiveFrom: "2027-12-01", effectiveUntil: null } as const;

test("knowledge reads return the latest policy with its source", async () => {
  expect(await latestTopicPolicy(scripted().pool, session, "discounts")).toBeNull();
  expect(await latestTopicPolicy(scripted({ rows: [policyRow] }).pool, session, "discounts")).toMatchObject({
    content: policyRow.body, source: { type: "policy", version: 2 },
  });
});

test("knowledge publishing is staff-only and version-checked", async () => {
  expect(await publishTopicPolicy(scripted().pool, session, "discounts", publication)).toBeNull();
  const stale = scripted({}, { rows: [{ ...policyRow, version: 3 }] });
  expect(await publishTopicPolicy(stale.pool, staff, "discounts", publication)).toBe("conflict");
  const published = scripted({}, { rows: [policyRow] }, { rows: [{ ...policyRow, version: 3, body: publication.content }] });
  expect(await publishTopicPolicy(published.pool, staff, "discounts", publication)).toMatchObject({ source: { version: 3 } });
  const first = scripted({}, { rows: [] }, { rows: [{ ...policyRow, version: 1, body: publication.content }] });
  expect(await publishTopicPolicy(first.pool, staff, "discounts", { ...publication, expectedVersion: 0 })).toMatchObject({ source: { version: 1 } });
});

type TourResult = Awaited<ReturnType<ReadTools["tourAvailability"]>>;

function tourReads(result: TourResult) {
  return { tourAvailability: () => Promise.resolve(result) } as unknown as ReadTools;
}

test("approval validation allows only fixed review text and current tour evidence", async () => {
  const unused = tourReads({ status: "unavailable", sources: [], observedAt: "2027-11-15T17:00:00.000Z" });
  const review = phaseThreeApprovalValidator(unused);
  expect(await review(requestContext, { kind: "review", message: "Individually cleared for attendance.", sources: [] })).toBe("restricted");
  const current: TourResult = { status: "ok", data: [slot], sources: [source], observedAt: "2027-11-15T17:00:00.000Z" };
  const validate = (reads: ReadTools, proposal = tourProposal) => phaseThreeApprovalValidator(reads)(requestContext, proposal);
  expect(await validate(tourReads(current))).toBe("allowed");
  expect(await validate(tourReads({ status: "ok", data: [slot], sources: [{ ...source, version: 2 }], observedAt: current.observedAt }))).toBe("stale");
  expect(await validate(tourReads({ status: "ok", data: [], sources: [source], observedAt: current.observedAt }))).toBe("stale");
  expect(await validate(tourReads({ status: "stale", sources: [], observedAt: current.observedAt }))).toBe("stale");
  expect(await validate(tourReads({ status: "forbidden", sources: [], observedAt: current.observedAt }))).toBe("restricted");
  expect(await validate(tourReads(current), { ...tourProposal, slotId: "9d5e4f6a-0f42-4b8e-b8d6-3d4a61ab3d5f" })).toBe("restricted");
});
