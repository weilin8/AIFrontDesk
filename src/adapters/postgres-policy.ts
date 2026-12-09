import type { Database } from "./demo-workspaces.ts";
import type { DemoSession } from "../domain/demo-session.ts";
import { regularHours, type HoursPolicy } from "../application/hours-policy.ts";

import type { PolicyPublication } from "../contracts/api.ts";

type PolicyRow = { body: string } & Omit<HoursPolicy["source"], "type">;

function evidence(row: PolicyRow): HoursPolicy {
  const { body, ...source } = row;
  return { body, source: { type: "policy", ...source } };
}

const evidenceFields = `body, policy_id AS "recordId", version, title,
  to_char(effective_from, 'YYYY-MM-DD') AS "effectiveFrom",
  to_char(effective_until, 'YYYY-MM-DD') AS "effectiveUntil"`;

export function policyStore(db: Database) {
  return {
    async read(session: DemoSession, onDate: string) {
      const { rows } = await db.query<PolicyRow>(`SELECT ${evidenceFields} FROM (
        SELECT * FROM desk_policy_versions
        WHERE (workspace_id, center_id, policy_id) = ($1, $2, $3)
          AND effective_from <= $4::date
        ORDER BY version DESC LIMIT 1
      ) current_policy WHERE audience IN ('all', 'parent') AND (effective_until IS NULL OR $4::date < effective_until)`, [session.workspaceId, session.centerId, session.hoursPolicyId, onDate]);
      return rows[0] ? evidence(rows[0]) : null;
    },
    async publish(session: DemoSession, id: string, change: PolicyPublication) {
      if (session.role !== "staff" || id !== session.hoursPolicyId || !regularHours(change.content)) return null;
      const { rows } = await db.query<PolicyRow>(`INSERT INTO desk_policy_versions
        (workspace_id, center_id, policy_id, version, title, body, audience, effective_from, effective_until, published_by)
        SELECT w.id, w.center_id, w.hours_policy_id, $4::int + 1, $5, $6, $7, $8, $9, s.actor_id
        FROM desk_workspaces w JOIN desk_sessions s ON (s.workspace_id, s.center_id) = (w.id, w.center_id)
        WHERE (w.id, w.center_id, w.hours_policy_id) = ($1, $2, $3)
          AND s.actor_id = $10 AND s.role = 'staff' AND w.expires_at > now()
          AND $4 = (SELECT max(version) FROM desk_policy_versions
            WHERE (workspace_id, center_id, policy_id) = ($1, $2, $3))
        ON CONFLICT DO NOTHING RETURNING ${evidenceFields}`,
        [session.workspaceId, session.centerId, id, change.expectedVersion, change.title, change.content,
          change.audience, change.effectiveFrom, change.effectiveUntil, session.actorId]);
      return rows[0] ? evidence(rows[0]).source : null;
    },
    async latest(session: DemoSession) {
      const { rows } = await db.query<PolicyRow>(`SELECT ${evidenceFields} FROM desk_policy_versions
        WHERE (workspace_id, center_id, policy_id) = ($1, $2, $3) ORDER BY version DESC LIMIT 1`,
        [session.workspaceId, session.centerId, session.hoursPolicyId]);
      return rows[0] ? evidence(rows[0]) : null;
    },
  };
}
