import { createReadTools, type EvidenceRecord } from "../application/read-tools.ts";
import type { Database } from "./demo-workspaces.ts";

const authorize = `WITH authorized AS (
  SELECT 1 FROM desk_sessions s JOIN desk_workspaces w ON (w.id, w.center_id) = (s.workspace_id, s.center_id)
  WHERE (s.workspace_id, s.center_id, s.actor_id, s.role) = ($1, $2, $3, $4) AND w.expires_at > now()
)`;

const sourceFields = `'version', version, 'title', title,
  'effectiveFrom', to_char(effective_from, 'YYYY-MM-DD'), 'effectiveUntil', to_char(effective_until, 'YYYY-MM-DD')`;

const policies = `${authorize}
  SELECT evidence.* FROM authorized
  LEFT JOIN LATERAL (
    SELECT jsonb_build_object('type', 'policy', 'recordId', policy_id, ${sourceFields}) AS source,
      body AS data, COALESCE(effective_until <= $6::date, false) AS stale
    FROM (
      SELECT DISTINCT ON (policy_id) * FROM desk_policy_versions
      WHERE (workspace_id, center_id, topic) = ($1, $2, $5) AND effective_from <= $6::date
      ORDER BY policy_id, version DESC
    ) current_policy
    WHERE audience IN ('all', $4)
  ) evidence ON true`;

const operational = `${authorize}
  SELECT evidence.* FROM authorized
  LEFT JOIN LATERAL (
    SELECT jsonb_build_object('type', kind, 'recordId', record_id, ${sourceFields}) AS source, data,
      COALESCE(effective_until <= $6::date, false) OR COALESCE(fresh_until <= $7::timestamptz, false) AS stale
    FROM (
      SELECT DISTINCT ON (record_id) kind, record_id, version, title, effective_from, effective_until, fresh_until, data
      FROM desk_operational_evidence
      WHERE (workspace_id, center_id, lookup_key) = ($1, $2, $5) AND kind = $8 AND effective_from <= $6::date
      ORDER BY record_id, version DESC
    ) current_record
    ORDER BY data->>'startsAt', record_id
  ) evidence ON true`;

const evidenceKind = { calendar: "calendar", tuition: "tuition", meals: "menu", tourAvailability: "tour_slot" } as const;

export function postgresReadTools(db: Database) {
  return createReadTools(async (context, selection) => {
    const { workspaceId, centerId, actorId, role } = context;
    const scope = [workspaceId, centerId, actorId, role, selection.key, selection.onDate];
    const { rows } = selection.tool === "policySearch"
      ? await db.query<EvidenceRecord>(policies, scope)
      : await db.query<EvidenceRecord>(operational, [...scope, selection.observedAt, evidenceKind[selection.tool]]);
    return rows.length ? rows.filter(row => row.source !== null) : null;
  });
}
