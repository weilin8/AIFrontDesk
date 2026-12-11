import { randomUUID } from "node:crypto";
import type { Database } from "../../src/adapters/demo-workspaces.ts";
import type { DemoSession } from "../../src/domain/demo-session.ts";

function centerDay(timeZone: string, now: number, daysAhead = 0) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(now + daysAhead * 86_400_000));
}

export async function addUpcomingTour(db: Database, session: DemoSession, now = Date.now()) {
  const day = centerDay(session.timezone, now, 2);
  const slotId = randomUUID();
  const startsAt = `${day}T20:00:00Z`;
  await db.query(`INSERT INTO desk_operational_evidence
    (workspace_id, center_id, kind, lookup_key, record_id, version, title, effective_from, effective_until, fresh_until, data)
    VALUES ($1, $2, 'tour_slot', $3::text, $4, 1, 'Fixture tour', $3::date, $3::date + 1, $5::timestamptz, $6)`,
  [session.workspaceId, session.centerId, day, slotId, startsAt, { slotId, startsAt, timeZone: session.timezone }]);
  return { day, slotId, startsAt };
}

export async function publishBrowserEvidence(db: Database, session: DemoSession, now: number) {
  const day = centerDay(session.timezone, now);
  await db.query(`WITH fixtures(kind, lookup_key, title, data) AS (VALUES
    ('calendar', $3::text, 'Fixture calendar', jsonb_build_object('status', 'open',
      'opensAt', $3 || 'T15:30:00Z', 'closesAt', ($3::date + 1)::text || 'T01:30:00Z')),
    ('menu', $3, 'Fixture daily menu', '{"items":["Rice","Beans"]}'::jsonb),
    ('tuition', 'infant', 'Fixture infant tuition', '{"amountInCents":185000,"currency":"USD","interval":"month"}'::jsonb)
  )
  INSERT INTO desk_operational_evidence
    (workspace_id, center_id, kind, lookup_key, record_id, version, title, effective_from, data)
  SELECT $1, $2, fixtures.kind, fixtures.lookup_key, COALESCE(current.record_id, gen_random_uuid()),
    COALESCE(current.version, 0) + 1, fixtures.title, $3::date, fixtures.data
  FROM fixtures LEFT JOIN LATERAL (
    SELECT record_id, version FROM desk_operational_evidence
    WHERE (workspace_id, center_id, kind, lookup_key) = ($1, $2, fixtures.kind, fixtures.lookup_key)
    ORDER BY version DESC LIMIT 1
  ) current ON true`, [session.workspaceId, session.centerId, day]);
  await db.query(`INSERT INTO desk_policy_versions
    (workspace_id, center_id, policy_id, version, title, body, audience, topic, effective_from)
    SELECT $1, $2, policy_id, version + 1, title, body, audience, topic, $3::date
    FROM desk_policy_versions WHERE (workspace_id, center_id, topic) = ($1, $2, 'illness')
    ORDER BY version DESC LIMIT 1`, [session.workspaceId, session.centerId, day]);
}
