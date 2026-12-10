import { readFile } from "node:fs/promises";
import pg from "pg";
import { expect, test } from "vitest";
import { provisionWorkspace, resolveSession, resetWorkspace } from "../../src/adapters/demo-workspaces.ts";
import { inWorkspace } from "../../src/adapters/postgres-chat.ts";
import { listKnowledge, publishKnowledge, readKnowledge } from "../../src/adapters/postgres-knowledge-catalog.ts";
import { postgresReadTools } from "../../src/adapters/postgres-read-tools.ts";
import { knowledgePublish, type KnowledgeDetail } from "../../src/contracts/knowledge.ts";
import { withTestSchema } from "../support/test-postgres.ts";

const now = new Date("2027-11-10T18:00:00Z");
const chapter = "00000000-0000-4000-8000-000000000001";
const publication = { confirmed: true, expectedVersion: 2, title: "Little Oaks", effectiveFrom: "2027-11-12", effectiveUntil: "2027-12-01" };
const migrations = ["phase-1", "phase-2-read-tools", "phase-2-approvals", "phase-2-operator", "phase-3", "handbook", "phase-4", "phase-5"];

async function workspace(pool: pg.Pool) {
  const codes = await provisionWorkspace(pool);
  const parent = await resolveSession(pool, codes.parent);
  const staff = await resolveSession(pool, codes.staff);
  if (!parent || !staff) throw new Error("Missing synthetic sessions");
  return { parent, staff, staffCode: codes.staff };
}

async function withKnowledge<T>(exercise: (pool: pg.Pool) => Promise<T>) {
  return withTestSchema(async (_, schema) => {
    const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, options: `-c search_path=${schema}` });
    try {
      for (const migration of migrations) {
        await pool.query(await readFile(new URL(`../../db/${migration}.sql`, import.meta.url), "utf8"));
      }
      return await exercise(pool);
    } finally {
      await pool.end();
    }
  });
}

function expectScheduledChapter(detail: KnowledgeDetail | null, author: string) {
  expect(detail).toMatchObject({ latestVersion: 3, effectiveVersion: 2 });
  expect(detail?.versions[0]).toMatchObject({ source: { version: 3 }, publishedBy: author });
  expect(detail?.versions[0]?.publishedAt).toEqual(expect.any(String));
  const previous = detail?.versions[1];
  expect(previous?.source.version).toBe(2);
  expect(previous?.kind === "policy" && previous.data.content).toContain("Children learn by playing");
}

test("catalog scope and scheduled publication preserve prior chapter versions and attribute the winner", async () => {
  await withKnowledge(async pool => {
    const { parent, staff, staffCode } = await workspace(pool);
    const { staff: neighbor } = await workspace(pool);
    const catalog = await listKnowledge(pool, staff);
    expect(catalog?.filter(item => item.topic === "handbook")).toHaveLength(7);
    for (const topic of ["hours", "backup_lunch", "illness", "tours", "discounts"]) {
      expect(catalog?.some(item => item.topic === topic)).toBe(true);
    }
    expect(await listKnowledge(pool, parent)).toBeNull();
    expect(await readKnowledge(pool, parent, chapter, now)).toBeNull();
    expect(await readKnowledge(pool, neighbor, staff.hoursPolicyId, now)).toBeNull();

    const change = knowledgePublish.parse({ ...publication, kind: "policy", content: "New packing list", audience: "all" });
    const publish = () => inWorkspace(pool, staff, client => publishKnowledge(client, staff, chapter, change), true);
    expect(await publishKnowledge(pool, parent, chapter, change)).toBe("missing");
    expect(await Promise.all([publish(), publish()])).toEqual(expect.arrayContaining(["published", "conflict"]));
    expectScheduledChapter(await readKnowledge(pool, staff, chapter, now), staff.actorId);
    expect(await readKnowledge(pool, neighbor, chapter, now)).toMatchObject({ latestVersion: 2 });

    const reads = postgresReadTools(pool);
    const context = { ...parent, conversationId: parent.actorId, clock: { now: () => now } };
    const sourceAt = async (onDate: string) => (await reads.handbook(context, { onDate })).sources.find(source => source.recordId === chapter);
    expect(await sourceAt("2027-11-10")).toMatchObject({ version: 2 });
    expect(await sourceAt("2027-11-12")).toMatchObject({ version: 3 });
    expect(await sourceAt("2027-12-01")).toBeUndefined();
    expect(await resetWorkspace(pool, staff)).toBe(true);
    expect(await readKnowledge(pool, staff, chapter, now)).toBeNull();
    const resetStaff = await resolveSession(pool, staffCode);
    if (!resetStaff) throw new Error("Missing reset staff session");
    expect(await readKnowledge(pool, resetStaff, chapter, now)).toMatchObject({ latestVersion: 2 });
  });
});

test("typed menu publication preserves old evidence and expires at the next Pacific midnight", async () => {
  await withKnowledge(async pool => {
    const { parent, staff } = await workspace(pool);
    const menu = (await listKnowledge(pool, staff))?.find(item => item.kind === "menu" && item.topic === "2027-11-10");
    if (!menu) throw new Error("Missing menu");
    const change = knowledgePublish.parse({ ...publication, kind: "menu", data: { items: ["Lentils"] },
      effectiveFrom: "2027-11-10", effectiveUntil: "2027-11-11", expectedVersion: 1 });
    const publish = (draft: typeof change) => inWorkspace(pool, staff, client => publishKnowledge(client, staff, menu.id, draft), true);
    expect(await publish({ ...change, effectiveUntil: null })).toBe("invalid");
    expect(await publish(change)).toBe("published");
    expect(await readKnowledge(pool, staff, menu.id, now)).toMatchObject({ versions: [
      { source: { version: 2 }, data: { items: ["Lentils"] } }, { source: { version: 1 }, data: { items: ["Rice", "Beans"] } },
    ] });
    const reads = postgresReadTools(pool);
    const context = { ...parent, conversationId: parent.actorId, clock: { now: () => now } };
    expect(await reads.meals(context, { onDate: "2027-11-10" })).toMatchObject({ status: "ok", data: { items: ["Lentils"] } });
    const expired = { ...context, clock: { now: () => new Date("2027-11-11T08:00:00Z") } };
    expect(await reads.meals(expired, { onDate: "2027-11-10" })).toMatchObject({ status: "stale" });
  });
});
