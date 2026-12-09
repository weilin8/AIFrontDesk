import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import type { DemoSession } from "../domain/demo-session.ts";

export type Database = Pick<pg.Pool, "query">;
const center = "44e0f553-2eb2-4bea-b73c-43601b2ddbdd";
const timeZone = "America/Los_Angeles";

function digest(credential: string) {
  return createHash("sha256").update(credential).digest("hex");
}

export async function provisionWorkspace(db: Database, { parent, staff }: { parent: string; staff: string } = { parent: randomUUID(), staff: randomUUID() }) {
  await db.query(`WITH workspace AS (
    INSERT INTO desk_workspaces (id, center_id, hours_policy_id) VALUES ($1, $2, $3)
    RETURNING id, center_id, hours_policy_id
  ), sessions AS (
    INSERT INTO desk_sessions (workspace_id, center_id, actor_id, role, credential_hash)
    SELECT id, center_id, $4::uuid, 'parent', $5 FROM workspace
    UNION ALL SELECT id, center_id, $6::uuid, 'staff', $7 FROM workspace
  )
  INSERT INTO desk_policy_versions (workspace_id, center_id, policy_id, version, title, body, audience, effective_from)
  SELECT id, center_id, hours_policy_id, 1, 'Regular weekday hours', '07:30–17:30', 'all', '2000-01-01' FROM workspace`,
    [randomUUID(), center, randomUUID(), randomUUID(), digest(parent), randomUUID(), digest(staff)]);
  return { parent, staff };
}

export async function resolveSession(db: Database, credential: string) {
  const { rows } = await db.query<Omit<DemoSession, "timezone">>(`SELECT s.workspace_id AS "workspaceId",
    s.center_id AS "centerId", s.actor_id AS "actorId", s.role, w.hours_policy_id AS "hoursPolicyId"
    FROM desk_sessions s JOIN desk_workspaces w ON (w.id, w.center_id) = (s.workspace_id, s.center_id)
    WHERE s.credential_hash = $1 AND w.expires_at > now()`, [digest(credential)]);
  const session = rows[0];
  return session ? { ...session, timezone: timeZone } : null;
}

export async function resetWorkspace(db: Database, session: DemoSession) {
  if (session.role !== "staff") return false;
  const { rows } = await db.query<{ reset: boolean }>(
    "SELECT desk_reset_workspace($1, $2, $3, $4, $5) AS reset",
    [session.workspaceId, session.centerId, session.actorId, randomUUID(), randomUUID()],
  );
  return rows[0]?.reset === true;
}
