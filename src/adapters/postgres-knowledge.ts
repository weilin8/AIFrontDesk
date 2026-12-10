import { randomUUID } from "node:crypto";
import type { PolicyPublication } from "../contracts/api.ts";
import type { SourceRef } from "../contracts/sources.ts";
import type { DemoSession } from "../domain/demo-session.ts";
import type { Database } from "./demo-workspaces.ts";

interface PolicyRow {
  body: string;
  recordId: string;
  version: number;
  title: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
}

function source(row: PolicyRow): SourceRef {
  return {
    type: "policy", recordId: row.recordId, version: row.version, title: row.title,
    effectiveFrom: row.effectiveFrom, effectiveUntil: row.effectiveUntil,
  };
}

const fields = `body, policy_id AS "recordId", version, title,
  to_char(effective_from, 'YYYY-MM-DD') AS "effectiveFrom",
  to_char(effective_until, 'YYYY-MM-DD') AS "effectiveUntil"`;

export async function latestTopicPolicy(db: Database, session: DemoSession, topic: "discounts") {
  const { rows } = await db.query<PolicyRow>(`SELECT ${fields} FROM desk_policy_versions
    WHERE (workspace_id, center_id, topic) = ($1, $2, $3) ORDER BY version DESC LIMIT 1`,
  [session.workspaceId, session.centerId, topic]);
  return rows[0] ? { content: rows[0].body, source: source(rows[0]) } : null;
}

export async function publishTopicPolicy(
  db: Database, session: DemoSession, topic: "discounts", publication: PolicyPublication,
) {
  if (session.role !== "staff") return null;
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [JSON.stringify([session.workspaceId, topic])]);
  const current = await latestTopicPolicy(db, session, topic);
  if ((current?.source.version ?? 0) !== publication.expectedVersion) return "conflict" as const;
  const policyId = current?.source.recordId ?? randomUUID();
  const { rows } = await db.query<PolicyRow>(`INSERT INTO desk_policy_versions
    (workspace_id, center_id, policy_id, version, title, body, audience, topic, effective_from, effective_until, published_by)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING ${fields}`,
  [session.workspaceId, session.centerId, policyId, publication.expectedVersion + 1, publication.title,
    publication.content, publication.audience, topic, publication.effectiveFrom, publication.effectiveUntil, session.actorId]);
  const row = rows[0];
  return row ? { content: row.body, source: source(row) } : null;
}

export function publishHandbookChapter(db: Database, session: DemoSession, id: string, publication: PolicyPublication) {
  return publishPolicyRecord(db, session, id, "handbook", publication);
}

export async function publishPolicyRecord(db: Database, session: DemoSession, id: string, topic: string, publication: PolicyPublication) {
  if (session.role !== "staff") return null;
  const { rows } = await db.query<PolicyRow>(`INSERT INTO desk_policy_versions
    (workspace_id, center_id, policy_id, version, title, body, audience, topic, effective_from, effective_until, published_by)
    SELECT $1, $2, $3, $4::int + 1, $5, $6, $7, $11, $8, $9, $10
    WHERE EXISTS (SELECT 1 FROM desk_sessions WHERE (workspace_id, center_id, actor_id, role) = ($1, $2, $10, 'staff'))
      AND $4 = (SELECT max(version) FROM desk_policy_versions
        WHERE (workspace_id, center_id, policy_id, topic) = ($1, $2, $3, $11))
    ON CONFLICT DO NOTHING RETURNING ${fields}`,
  [session.workspaceId, session.centerId, id, publication.expectedVersion, publication.title, publication.content,
    publication.audience, publication.effectiveFrom, publication.effectiveUntil, session.actorId, topic]);
  return rows[0] ? { content: rows[0].body, source: source(rows[0]) } : null;
}
