import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import pg from "pg";
import { expect, test } from "vitest";
import { provisionWorkspace, resolveSession, resetWorkspace } from "../../src/adapters/demo-workspaces.ts";
import { postgresApprovalStore } from "../../src/adapters/postgres-approval.ts";
import { humanApprovals } from "../../src/application/human-approval.ts";
import type { DemoSession } from "../../src/domain/demo-session.ts";
import { approvalCheckpoint } from "../../src/workflow/human-approval.ts";
import { withTestSchema } from "../support/test-postgres.ts";

function context(session: DemoSession, conversationId: string) {
  return { ...session, conversationId, clock: { now: () => new Date("2027-11-10T18:00:00.000Z") } };
}

async function setup(database: pg.Pool) {
  const base = await readFile(new URL("../../db/phase-1.sql", import.meta.url), "utf8");
  const approvals = await readFile(new URL("../../db/phase-2-approvals.sql", import.meta.url), "utf8");
  await database.query(base);
  await database.query(approvals);
  const workspace = await provisionWorkspace(database);
  const other = await provisionWorkspace(database);
  const parent = await resolveSession(database, workspace.parent);
  const staff = await resolveSession(database, workspace.staff);
  const neighbor = await resolveSession(database, other.staff);
  if (!parent || !staff || !neighbor) throw new Error("The fixture requires two provisioned workspaces");
  const conversationId = randomUUID();
  await database.query(
    "INSERT INTO desk_conversations (workspace_id, center_id, id, actor_id) VALUES ($1, $2, $3, $4)",
    [parent.workspaceId, parent.centerId, conversationId, parent.actorId],
  );
  return { parent: context(parent, conversationId), staff: context(staff, conversationId), neighbor: context(neighbor, conversationId) };
}

function service(database: pg.Pool, saver: PostgresSaver) {
  return humanApprovals(postgresApprovalStore(database), approvalCheckpoint(saver), () => Promise.resolve("allowed"));
}

test("rebuilds the graph from Postgres and consumes only one scoped staff decision across concurrent connections", async () => {
  await withTestSchema(async (pool, schema) => {
    const database = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, options: `-c search_path=${schema}` });
    try {
      const { parent, staff, neighbor } = await setup(database);
      const initialSaver = new PostgresSaver(pool, undefined, { schema });
      await initialSaver.setup();
      const id = randomUUID();
      const start = { id, expiresAt: "2027-11-11T18:00:00Z", proposal: { kind: "review", message: "Please see the published policy.", sources: [] } };
      const approve = { kind: "review", input: { decision: "approve" } };
      expect(await service(database, initialSaver).start(parent, start)).toBe("pending");
      const resumed = service(database, new PostgresSaver(pool, undefined, { schema }));
      expect(await resumed.start(parent, start)).toBe("pending");
      expect(await resumed.decide(neighbor, id, approve)).toBe("not_found");
      expect(await resumed.decide({ ...staff, conversationId: randomUUID() }, id, approve)).toBe("not_found");
      expect(await resumed.decide({ ...staff, actorId: parent.actorId }, id, approve)).toBe("forbidden");
      expect(await resumed.decide(parent, id, approve)).toBe("forbidden");
      const results = await Promise.all([
        resumed.decide(staff, id, approve),
        service(database, new PostgresSaver(pool, undefined, { schema })).decide(staff, id, approve),
      ]);
      expect(results.sort()).toEqual(["approved", "conflict"]);
      const approval = await database.query<{ decided_by: string }>("SELECT decided_by FROM desk_approvals WHERE id = $1", [id]);
      expect(approval.rows).toEqual([{ decided_by: staff.actorId }]);
      expect(await resetWorkspace(database, staff)).toBe(true);
      const remaining = await database.query("SELECT 1 FROM desk_approvals WHERE id = $1", [id]);
      expect(remaining.rowCount).toBe(0);
    } finally {
      await database.end();
    }
  });
});

function rollbackOn(store: ReturnType<typeof postgresApprovalStore>, selected: string): typeof store {
  return {
    lock: (context, id, use) => store.lock(context, id, async transaction => {
      const result = await use(transaction);
      if (result === selected) throw new Error("Simulated transaction rollback after checkpoint");
      return result;
    }),
  };
}

test("a rolled-back approval transaction can reconcile only the same persisted decision", async () => {
  await withTestSchema(async (pool, schema) => {
    const database = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, options: `-c search_path=${schema}` });
    try {
      const { parent, staff } = await setup(database);
      const saver = new PostgresSaver(pool, undefined, { schema });
      await saver.setup();
      const store = postgresApprovalStore(database);
      const interrupted = humanApprovals(rollbackOn(store, "approved"), approvalCheckpoint(saver), () => Promise.resolve("allowed"));
      const id = randomUUID();
      const start = { id, expiresAt: "2027-11-11T18:00:00Z", proposal: { kind: "review", message: "See the published policy.", sources: [] } };
      const approve = { kind: "review", input: { decision: "approve" } };
      const reject = { kind: "review", input: { decision: "reject" } };
      expect(await interrupted.start(parent, start)).toBe("pending");
      await expect(interrupted.decide(staff, id, approve)).rejects.toThrow("Simulated transaction rollback after checkpoint");
      const active = service(database, new PostgresSaver(pool, undefined, { schema }));
      expect(await active.decide(staff, id, reject)).toBe("conflict");
      expect(await active.decide(staff, id, approve)).toBe("approved");
      expect(await active.decide(staff, id, approve)).toBe("conflict");
    } finally {
      await database.end();
    }
  });
});

test("a conflicting orphan checkpoint cannot leave behind an unusable approval row", async () => {
  await withTestSchema(async (pool, schema) => {
    const database = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, options: `-c search_path=${schema}` });
    try {
      const { parent } = await setup(database);
      const saver = new PostgresSaver(pool, undefined, { schema });
      await saver.setup();
      const store = postgresApprovalStore(database);
      const interrupted = humanApprovals(rollbackOn(store, "pending"), approvalCheckpoint(saver), () => Promise.resolve("allowed"));
      const id = randomUUID();
      const proposal = { kind: "review", message: "See the published policy.", sources: [] };
      const start = { id, expiresAt: "2027-11-11T18:00:00Z", proposal };
      await expect(interrupted.start(parent, start)).rejects.toThrow("Simulated transaction rollback after checkpoint");
      const active = service(database, new PostgresSaver(pool, undefined, { schema }));
      expect(await active.start(parent, { ...start, proposal: { ...proposal, message: "Different draft." } })).toBe("conflict");
      const remaining = await database.query("SELECT 1 FROM desk_approvals WHERE id = $1", [id]);
      expect(remaining.rowCount).toBe(0);
      expect(await active.start(parent, start)).toBe("pending");
    } finally {
      await database.end();
    }
  });
});
