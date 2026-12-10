import { knowledgeDay, operationalVersion, policyContentAllowed } from "../application/knowledge-publication.ts";
import { knowledgeCatalog, knowledgeDetail, type KnowledgePublication } from "../contracts/knowledge.ts";
import type { DemoSession } from "../domain/demo-session.ts";
import type { Database } from "./demo-workspaces.ts";
import { publishPolicyRecord, publishTopicPolicy } from "./postgres-knowledge.ts";
import { policyStore } from "./postgres-policy.ts";

const scope = "(workspace_id, center_id) = ($1, $2)";
const authorized = `EXISTS (SELECT 1 FROM desk_sessions WHERE ${scope} AND actor_id = $3 AND role = 'staff')`;
const gap = { id: "discounts", kind: "policy", topic: "discounts", title: "Sibling discount", latestVersion: 0 } as const;

function staffScope(session: DemoSession) {
  return [session.workspaceId, session.centerId, session.actorId];
}

export async function listKnowledge(db: Database, session: DemoSession) {
  if (session.role !== "staff") return null;
  const { rows } = await db.query(`SELECT DISTINCT ON (catalog_id) catalog_id AS id, kind, topic, title, version AS "latestVersion"
    FROM desk_knowledge_versions WHERE ${scope} AND ${authorized}
    ORDER BY catalog_id, version DESC`, staffScope(session));
  const items = knowledgeCatalog.parse(rows);
  if (!items.some(item => item.id === gap.id)) items.push(gap);
  return items.sort((first, second) => first.title.localeCompare(second.title) || first.topic.localeCompare(second.topic));
}

interface VersionRow {
  kind: string;
  recordId: string;
  topic: string;
  version: number;
  title: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
  publishedBy: string | null;
  publishedAt: Date | null;
  booked: boolean;
  data: unknown;
}

async function readVersions(db: Database, session: DemoSession, id: string) {
  const { rows } = await db.query<VersionRow>(`SELECT kind, record_id AS "recordId", topic, version, title,
    to_char(effective_from, 'YYYY-MM-DD') AS "effectiveFrom", to_char(effective_until, 'YYYY-MM-DD') AS "effectiveUntil",
    published_by AS "publishedBy", published_at AS "publishedAt", data,
    kind = 'tour_slot' AND EXISTS (SELECT 1 FROM desk_bookings WHERE ${scope} AND slot_id = knowledge.record_id) AS booked
    FROM desk_knowledge_versions knowledge WHERE ${scope} AND ${authorized} AND catalog_id = $4
    ORDER BY version DESC`, [...staffScope(session), id]);
  return rows;
}

function versionView(row: VersionRow) {
  const { kind, recordId, version, title, effectiveFrom, effectiveUntil, data, publishedAt, publishedBy } = row;
  return {
    kind, data, publishedAt: publishedAt?.toISOString() ?? null, publishedBy,
    source: { type: kind, recordId, version, title, effectiveFrom, effectiveUntil },
  };
}

export async function readKnowledge(db: Database, session: DemoSession, id: string, now: Date) {
  if (session.role !== "staff") return null;
  const today = knowledgeDay(now, session.timezone);
  const rows = await readVersions(db, session, id);
  const latest = rows[0];
  if (!latest) {
    return id === gap.id ? { ...gap, asOf: today, booked: false, effectiveVersion: null, versions: [] } : null;
  }
  const { kind, topic, title, booked } = latest;
  const asOf = kind === "policy" || kind === "tuition" ? today : topic;
  const current = rows.find(row => row.effectiveFrom <= asOf);
  const effectiveVersion = current && (!current.effectiveUntil || asOf < current.effectiveUntil) ? current.version : null;
  return knowledgeDetail.parse({
    id, kind, topic, title, asOf, booked, latestVersion: latest.version, effectiveVersion, versions: rows.map(versionView),
  });
}

async function publishText(db: Database, session: DemoSession, id: string, topic: string,
  { expectedVersion, title, content, audience, effectiveFrom, effectiveUntil }: Extract<KnowledgePublication, { kind: "policy" }>,
) {
  if (!policyContentAllowed(topic, content)) return "invalid";
  const publication = { expectedVersion, title, content, audience, effectiveFrom, effectiveUntil };
  if (topic === "discounts") {
    const result = await publishTopicPolicy(db, session, topic, publication);
    return result && result !== "conflict" ? "published" : "conflict";
  }
  const result = topic === "hours"
    ? await policyStore(db).publish(session, id, publication)
    : await publishPolicyRecord(db, session, id, topic, publication);
  return result ? "published" : "conflict";
}

async function duplicateTourTime(db: Database, session: DemoSession, id: string, startsAt: string) {
  const { rowCount } = await db.query(`SELECT 1 FROM (
      SELECT DISTINCT ON (record_id) record_id, data FROM desk_operational_evidence
      WHERE ${scope} AND kind = 'tour_slot' ORDER BY record_id, version DESC
    ) latest WHERE record_id <> $3 AND (data->>'startsAt')::timestamptz = $4::timestamptz`,
  [session.workspaceId, session.centerId, id, startsAt]);
  return rowCount !== 0;
}

async function publishOperational(db: Database, session: DemoSession, row: VersionRow,
  change: Exclude<KnowledgePublication, { kind: "policy" }>,
) {
  const { kind, title, effectiveFrom, effectiveUntil } = change;
  const { recordId, topic, version, booked } = row;
  const value = operationalVersion(change, topic, recordId, session.timezone);
  if (!value) return "invalid";
  if (booked || (kind === "tour_slot" && value.freshUntil && await duplicateTourTime(db, session, recordId, value.freshUntil))) return "conflict";
  const { rowCount } = await db.query(`INSERT INTO desk_operational_evidence
    (workspace_id, center_id, kind, lookup_key, record_id, version, title, effective_from, effective_until,
      fresh_until, data, published_by, published_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9,
      CASE WHEN $3 = 'menu' THEN $9::date::timestamp AT TIME ZONE $13 ELSE $10::timestamptz END, $11, $12, now())
    ON CONFLICT DO NOTHING`,
  [session.workspaceId, session.centerId, kind, topic, recordId, version + 1, title, effectiveFrom, effectiveUntil,
    value.freshUntil, value.data, session.actorId, session.timezone]);
  return rowCount === 1 ? "published" : "conflict";
}

export async function publishKnowledge(db: Database, session: DemoSession, id: string, change: KnowledgePublication) {
  if (session.role !== "staff") return "missing";
  const [latest] = await readVersions(db, session, id);
  if (!latest && id !== gap.id) return "missing";
  const current = latest ?? { kind: gap.kind, topic: gap.topic, version: 0 };
  if (change.expectedVersion !== current.version) return "conflict";
  if (change.kind !== current.kind) return "invalid";
  if (change.kind === "policy") return publishText(db, session, id, current.topic, change);
  if (!latest) return "invalid";
  return publishOperational(db, session, latest, change);
}
