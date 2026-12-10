import { expect, test, vi } from "vitest";
import { listKnowledge, publishKnowledge, readKnowledge } from "../../src/adapters/postgres-knowledge-catalog.ts";
import type { Database } from "../../src/adapters/demo-workspaces.ts";
import type { DemoSession } from "../../src/domain/demo-session.ts";
import { knowledgePublish } from "../../src/contracts/knowledge.ts";

const id = "00000000-0000-4000-8000-000000000001";
const staff: DemoSession = { workspaceId: id, centerId: id, actorId: id, hoursPolicyId: id, role: "staff", timezone: "America/Los_Angeles" };
const parent = { ...staff, role: "parent" } as const;
const now = new Date("2027-11-10T18:00:00Z");
const row = { kind: "policy", topic: "handbook", recordId: id, version: 1, title: "Handbook", effectiveFrom: "2027-11-11",
  effectiveUntil: null, publishedBy: null, publishedAt: null, booked: false, data: { content: "Seed.", audience: "parent" } };
const publication = { expectedVersion: 1, confirmed: true, title: "Little Oaks", effectiveFrom: "2027-11-15", effectiveUntil: null };
const draft = { ...publication, kind: "policy", content: "New text.", audience: "all" };

function database(...responses: { rows?: unknown[]; rowCount?: number }[]) {
  const query = vi.fn(() => Promise.resolve(responses.shift() ?? { rows: [], rowCount: 0 }));
  return { query } as unknown as Database;
}

test("catalog contains a gap until published and projects scheduled and expired history", async () => {
  expect(await listKnowledge(database(), parent)).toBeNull();
  expect(await readKnowledge(database(), parent, id, now)).toBeNull();
  expect(await readKnowledge(database(), staff, id, now)).toBeNull();
  expect(await readKnowledge(database(), staff, "discounts", now)).toMatchObject({ versions: [], latestVersion: 0 });
  expect(await listKnowledge(database({ rows: [{ id, kind: "policy", topic: "hours", title: "Regular hours", latestVersion: 1 }] }), staff))
    .toMatchObject([{ id, title: "Regular hours" }, { id: "discounts", latestVersion: 0 }]);
  const scheduled = { ...row, version: 2, effectiveFrom: "2027-11-10", effectiveUntil: "2027-11-12", publishedAt: now, publishedBy: id };
  expect(await readKnowledge(database({ rows: [scheduled, row] }), staff, id, now)).toMatchObject({
    effectiveVersion: 2, versions: [{ publishedAt: now.toISOString(), publishedBy: id }, { publishedAt: null, publishedBy: null }],
  });
  expect(await readKnowledge(database({ rows: [row] }), staff, id, now)).toMatchObject({ effectiveVersion: null });
  expect(await readKnowledge(database({ rows: [scheduled] }), staff, id, new Date("2027-11-12T18:00:00Z"))).toMatchObject({ effectiveVersion: null });
});

test("publication rejects wrong scope, stale versions, content and record type", async () => {
  const policy = knowledgePublish.parse(draft);
  expect(await publishKnowledge(database(), parent, id, policy)).toBe("missing");
  expect(await publishKnowledge(database(), staff, id, policy)).toBe("missing");
  expect(await publishKnowledge(database({ rows: [row] }), staff, id, { ...policy, expectedVersion: 0 })).toBe("conflict");
  expect(await publishKnowledge(database({ rows: [{ ...row, kind: "menu" }] }), staff, id, policy)).toBe("invalid");
  expect(await publishKnowledge(database({ rows: [{ ...row, topic: "hours" }] }), staff, id, policy)).toBe("invalid");
  expect(await publishKnowledge(database({ rows: [row] }), staff, id, policy)).toBe("conflict");
  const result = { body: "New text.", recordId: id, version: 2, title: row.title, effectiveFrom: row.effectiveFrom, effectiveUntil: null };
  expect(await publishKnowledge(database({ rows: [row] }, { rows: [result] }), staff, id, policy)).toBe("published");
});

test("tour changes reject wrong days, booked slots and overlapping times", async () => {
  const slot = { ...row, kind: "tour_slot", topic: "2027-11-15" };
  const edit = knowledgePublish.parse({ ...publication, kind: "tour_slot",
    effectiveUntil: "2027-11-16", data: { startsAt: "2027-11-15T20:00:00Z" } });
  expect(await publishKnowledge(database({ rows: [slot] }), staff, id, { ...edit, effectiveUntil: null })).toBe("invalid");
  expect(await publishKnowledge(database({ rows: [{ ...slot, booked: true }] }), staff, id, edit)).toBe("conflict");
  expect(await publishKnowledge(database({ rows: [slot] }, { rowCount: 1 }), staff, id, edit)).toBe("conflict");
  expect(await publishKnowledge(database({ rows: [slot] }, { rowCount: 0 }, { rowCount: 1 }), staff, id, edit)).toBe("published");
});
