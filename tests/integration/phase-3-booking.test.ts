import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { expect, test } from "vitest";
import { completeTour } from "../../src/adapters/postgres-actions.ts";
import { provisionWorkspace, resolveSession } from "../../src/adapters/demo-workspaces.ts";
import { sourceRef } from "../../src/contracts/sources.ts";
import { withTestSchema } from "../support/test-postgres.ts";

async function install(database: pg.Pool) {
  for (const file of ["phase-1.sql", "phase-2-read-tools.sql", "phase-2-approvals.sql", "phase-2-operator.sql", "phase-3.sql"]) {
    await database.query(await readFile(new URL(`../../db/${file}`, import.meta.url), "utf8"));
  }
}

test("commits one simulated booking, returns its receipt on parallel retry, and rejects a changed source version", async () => {
  await withTestSchema(async (_pool, schema) => {
    const database = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, options: `-c search_path=${schema}` });
    try {
      await install(database);
      const workspace = await provisionWorkspace(database);
      const parent = await resolveSession(database, workspace.parent);
      if (!parent) throw new Error("Missing synthetic parent session");
      const conversationId = randomUUID();
      await database.query(`INSERT INTO desk_conversations (workspace_id, center_id, id, actor_id)
        VALUES ($1, $2, $3, $4)`, [parent.workspaceId, parent.centerId, conversationId, parent.actorId]);
      const { rows } = await database.query<{ recordId: string; version: number; title: string; effectiveFrom: string; effectiveUntil: string; data: unknown }>(`
        SELECT record_id AS "recordId", version, title, to_char(effective_from, 'YYYY-MM-DD') AS "effectiveFrom",
          to_char(effective_until, 'YYYY-MM-DD') AS "effectiveUntil", data
        FROM desk_operational_evidence WHERE (workspace_id, center_id, kind) = ($1, $2, 'tour_slot') LIMIT 1`,
      [parent.workspaceId, parent.centerId]);
      const row = rows[0];
      if (!row) throw new Error("Missing synthetic tour slot");
      const source = sourceRef.parse({
        type: "tour_slot", recordId: row.recordId, version: row.version, title: row.title,
        effectiveFrom: row.effectiveFrom, effectiveUntil: row.effectiveUntil,
      });
      const approvalId = randomUUID();
      const proposal = { kind: "tour", slotId: row.recordId, sources: [source] };
      await database.query(`INSERT INTO desk_approvals
        (workspace_id, center_id, conversation_id, requester_id, id, expires_at, proposal, fingerprint, resolution, decided_by)
        VALUES ($1, $2, $3, $4, $5, '2027-11-11T18:00:00Z', $6, 'fixture', $7, $4)`,
      [parent.workspaceId, parent.centerId, conversationId, parent.actorId, approvalId, proposal,
        { actorId: parent.actorId, status: "approved", decision: { kind: "tour", input: { decision: "confirm" } } }]);
      const [first, second] = await Promise.all([
        completeTour(database, parent, conversationId, approvalId, source),
        completeTour(database, parent, conversationId, approvalId, source),
      ]);
      expect(first).toEqual(second);
      expect(first).toMatchObject({ outcome: "action_completed", receipt: { slotId: row.recordId } });
      expect((await database.query("SELECT 1 FROM desk_bookings")).rowCount).toBe(1);

      const changedApproval = randomUUID();
      await database.query(`INSERT INTO desk_approvals
        (workspace_id, center_id, conversation_id, requester_id, id, expires_at, proposal, fingerprint, resolution, decided_by)
        VALUES ($1, $2, $3, $4, $5, '2027-11-11T18:00:00Z', $6, 'changed', $7, $4)`,
      [parent.workspaceId, parent.centerId, conversationId, parent.actorId, changedApproval, proposal,
        { actorId: parent.actorId, status: "approved", decision: { kind: "tour", input: { decision: "confirm" } } }]);
      await database.query(`INSERT INTO desk_operational_evidence
        (workspace_id, center_id, kind, lookup_key, record_id, version, title, effective_from, effective_until, fresh_until, data)
        SELECT workspace_id, center_id, kind, lookup_key, record_id, 2, title, effective_from, effective_until, fresh_until, data
        FROM desk_operational_evidence WHERE (workspace_id, center_id, kind, record_id, version) = ($1, $2, 'tour_slot', $3, 1)`,
      [parent.workspaceId, parent.centerId, row.recordId]);
      expect(await completeTour(database, parent, conversationId, changedApproval, source)).toBeNull();
      expect((await database.query("SELECT 1 FROM desk_bookings")).rowCount).toBe(1);
    } finally {
      await database.end();
    }
  });
});
