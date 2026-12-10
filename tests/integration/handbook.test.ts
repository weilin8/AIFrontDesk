import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { provisionWorkspace, resolveSession } from "../../src/adapters/demo-workspaces.ts";
import { publishHandbookChapter } from "../../src/adapters/postgres-knowledge.ts";
import { postgresReadTools } from "../../src/adapters/postgres-read-tools.ts";
import { withTestSchema } from "../support/test-postgres.ts";

test("staff publishes a new chapter version without overwriting history or crossing scope", async () => {
  await withTestSchema(async (pool, schema) => {
    const client = await pool.connect();
    try {
      await client.query(`SET search_path TO "${schema}"`);
    for (const file of ["phase-1.sql", "phase-2-read-tools.sql", "handbook.sql"]) {
      await client.query(await readFile(new URL(`../../db/${file}`, import.meta.url), "utf8"));
    }
    const keys = await provisionWorkspace(client);
    const other = await provisionWorkspace(client);
    const staff = await resolveSession(client, keys.staff);
    const parent = await resolveSession(client, keys.parent);
    const otherStaff = await resolveSession(client, other.staff);
    if (!staff || !parent || !otherStaff) throw new Error("Missing synthetic session");
    const id = "00000000-0000-4000-8000-000000000001";
    const seeded = await client.query<{ version: number; body: string }>("SELECT version, body FROM desk_policy_versions WHERE workspace_id = $1 AND policy_id = $2 ORDER BY version", [staff.workspaceId, id]);
    expect(seeded.rows.map(row => row.version)).toEqual([1, 2]);
    expect(seeded.rows[1]?.body).toContain("11:30 a.m.");
    expect(seeded.rows[1]?.body).toContain("1:00 p.m.");
    const change = { expectedVersion: 2, title: "Revised chapter", content: "Revised packing guidance", audience: "parent" as const, effectiveFrom: "2026-01-01", effectiveUntil: null };
    expect(await publishHandbookChapter(client, parent, id, change)).toBeNull();
    expect(await publishHandbookChapter(client, staff, id, change)).toMatchObject({ source: { version: 3 } });
    expect(await publishHandbookChapter(client, staff, id, change)).toBeNull();
    expect(await publishHandbookChapter(client, otherStaff, id, { ...change, expectedVersion: 3 })).toBeNull();
    const context = { ...parent, conversationId: parent.actorId, clock: { now: () => new Date("2026-12-09T18:00:00Z") } };
    const current = await postgresReadTools(client).handbook(context, { onDate: "2026-12-09" });
    expect(current.status).toBe("ok");
    expect(current.sources.some(source => source.recordId === id && source.version === 3)).toBe(true);
    const { rows } = await client.query<{ version: number }>("SELECT version FROM desk_policy_versions WHERE workspace_id = $1 AND policy_id = $2 ORDER BY version", [staff.workspaceId, id]);
    expect(rows).toEqual([{ version: 1 }, { version: 2 }, { version: 3 }]);
    } finally {
      client.release();
    }
  });
});
