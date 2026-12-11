import type { z } from "zod";
import type { reviewListQuery } from "../contracts/api.ts";
import { metricsResponse, reviewItem, reviewsResponse } from "../contracts/operator.ts";
import { traceResponse, type ExecutionTrace } from "../contracts/operator.ts";
import type { DemoSession } from "../domain/demo-session.ts";
import { knowledgeDay } from "../application/knowledge-publication.ts";
import type { Database } from "./demo-workspaces.ts";
import { disposeRating } from "./postgres-response-ratings.ts";
import { closeHandoff } from "./postgres-handoff.ts";

const reviewScope = `WITH base AS (
  SELECT *, CASE WHEN status = 'pending' AND expires_at <= $3 THEN 'expired' ELSE status END AS current_status
  FROM desk_review_queue WHERE (workspace_id, center_id) = ($1, $2)
), feedback AS (
  SELECT e.id, e.sequence, e.trace->'response'->'sources' AS sources, f.note, f.rated_at, f.staff_id, f.review_status
  FROM desk_response_ratings f JOIN desk_exchanges e
    ON (e.workspace_id, e.center_id, e.id) = (f.workspace_id, f.center_id, f.exchange_id)
  WHERE (f.workspace_id, f.center_id) = ($1, $2) AND f.rating = 'needs_improvement'
), cases AS (
  SELECT base.id, base.sequence, base.created_at, base.reason, base.sources, base.has_handoff, base.approval_id,
    base.current_status, feedback.note, feedback.rated_at, feedback.staff_id
  FROM base LEFT JOIN feedback USING (id)
  WHERE base.current_status = 'pending' OR feedback.id IS NULL
  UNION ALL
  SELECT feedback.id, feedback.sequence, feedback.rated_at, 'response_feedback', feedback.sources,
    false, NULL, coalesce(feedback.review_status, 'pending'),
    feedback.note, feedback.rated_at, feedback.staff_id
  FROM feedback LEFT JOIN base USING (id)
  WHERE base.current_status IS DISTINCT FROM 'pending'
)
SELECT id, reason, sources, sequence, created_at, has_handoff, approval_id, note,
  rated_at, staff_id, current_status AS status FROM cases`;

interface ReviewRow {
  id: string;
  reason: string;
  sources: unknown;
  status: string;
  createdAt: Date;
  note: string | null;
  rated_at: Date | null;
  staff_id: string | null;
  question?: string;
  familyWaiting?: boolean;
  timeSensitive?: boolean;
}

const reviewColumns = 'id, reason, sources, status, created_at AS "createdAt", note, rated_at, staff_id';

function reviewView(row: ReviewRow) {
  const { id, reason, sources, status, createdAt, note, rated_at, staff_id } = row;
  const feedback = rated_at ? { rating: "needs_improvement", note, ratedAt: rated_at.toISOString(), staffId: staff_id } : undefined;
  return reviewItem.parse({ id, traceId: id, reason, sources, status, createdAt: createdAt.toISOString(), feedback, question: row.question, familyWaiting: row.familyWaiting, timeSensitive: row.timeSensitive });
}

const pageSize = 20;
type TerminalStatus = "resolved" | "dismissed";

export async function reviewQueue(client: Database, session: DemoSession, query: z.infer<typeof reviewListQuery>, now: Date) {
  const { rows } = await client.query<ReviewRow>(`
    WITH queue AS (
      SELECT ${reviewColumns}, e.question, waiting.active AS "familyWaiting",
        waiting.active AND e.time_sensitive AS "timeSensitive",
        CASE WHEN waiting.active AND e.time_sensitive THEN 0 WHEN waiting.active THEN 1 ELSE 2 END AS priority,
        CASE WHEN waiting.active THEN extract(epoch FROM h.requested_at)
          ELSE -scoped.sequence END AS ordering, scoped.sequence
      FROM (${reviewScope}) scoped
      JOIN LATERAL (
        SELECT question, (trace->'response') ? 'staffFollowUp' AS time_sensitive
        FROM desk_exchanges WHERE (workspace_id, center_id, id) = ($1, $2, scoped.id)
      ) e ON true
      LEFT JOIN LATERAL (
        SELECT requested_at, expires_at, closed_at, replied_at FROM desk_staff_handoffs
        WHERE (workspace_id, center_id, exchange_id) = ($1, $2, scoped.id)
      ) h ON true
      CROSS JOIN LATERAL (
        SELECT coalesce(status = 'pending' AND h.expires_at > $3 AND h.closed_at IS NULL AND h.replied_at IS NULL, false) AS active
      ) waiting
      WHERE ($4::text IS NULL OR status = $4)
    )
    SELECT * FROM queue
    WHERE ($5::uuid IS NULL OR (priority, ordering, sequence) > (SELECT priority, ordering, sequence FROM queue WHERE id = $5))
    ORDER BY priority, ordering, sequence LIMIT $6`,
  [session.workspaceId, session.centerId, now, query.status ?? null, query.cursor ?? null, pageSize + 1]);
  return reviewsResponse.parse({
    items: rows.slice(0, pageSize).map(reviewView),
    nextCursor: rows.length > pageSize ? rows[pageSize - 1]?.id : null,
  });
}

export async function queueItem(client: Database, session: DemoSession, id: string, now: Date) {
  const { rows } = await client.query<ReviewRow>(`
    SELECT ${reviewColumns} FROM (${reviewScope}) scoped WHERE id = $4`,
  [session.workspaceId, session.centerId, now, id]);
  return rows[0] ? reviewView(rows[0]) : null;
}

export async function conversationReviews(client: Database, session: DemoSession, id: string, now: Date) {
  const { rows } = await client.query<ReviewRow>(`
    SELECT ${reviewColumns} FROM (${reviewScope}) scoped WHERE id IN (
      SELECT id FROM desk_exchanges WHERE (workspace_id, center_id, conversation_id) = ($1, $2, $4)
    )`, [session.workspaceId, session.centerId, now, id]);
  return new Map(rows.map(row => [row.id, reviewView(row)]));
}

async function verifiedReplay(client: Database, scope: string[], replayTraceId: string, discountDate: string | null) {
  const replay = await client.query(`WITH discount AS (
    SELECT policy_id, version, audience, effective_until FROM desk_policy_versions
    WHERE (workspace_id, center_id, topic) = ($1, $2, 'discounts') AND effective_from <= $5::date
    ORDER BY version DESC LIMIT 1
  )
  SELECT 1 FROM desk_replays
    WHERE (workspace_id, center_id, original_trace_id, replay_trace_id) = ($1, $2, $3, $4)
      AND trace->'response'->>'outcome' = 'answered'
      AND ($5::date IS NULL OR EXISTS (
        SELECT 1 FROM discount
        WHERE audience IN ('all', 'parent') AND (effective_until IS NULL OR effective_until > $5::date)
          AND (trace->'response'->'sources') @> jsonb_build_array(
            jsonb_build_object('type', 'policy', 'recordId', policy_id, 'version', version))
      ))`, [...scope, replayTraceId, discountDate]);
  return replay.rowCount === 1;
}

interface DispositionItem {
  status: string;
  reason: string;
  has_handoff: boolean;
  approval_id: string | null;
}

function needsReplay(item: DispositionItem) {
  return item.reason !== "response_feedback" && (!item.has_handoff || item.reason.startsWith("discounts_"));
}

function couldDispose(item: DispositionItem) {
  return item.status === "pending" && (!item.approval_id || item.reason.startsWith("discounts_"));
}

export async function recordDisposition(
  client: Database, session: DemoSession, id: string, status: TerminalStatus, now: Date, replayTraceId?: string,
) {
  const scope = [session.workspaceId, session.centerId, id];
  const { rows } = await client.query<DispositionItem>(
    `SELECT status, reason, has_handoff, approval_id FROM (${reviewScope}) scoped WHERE id = $4`,
    [session.workspaceId, session.centerId, now, id],
  );
  const item = rows[0];
  if (!item) return "missing";
  if (item.status === status) return "saved";
  if (!couldDispose(item)) return "conflict";
  const replayRequired = status === "resolved" && needsReplay(item);
  const discountDate = item.reason.startsWith("discounts_") ? knowledgeDay(now, session.timezone) : null;
  if (replayTraceId ? !await verifiedReplay(client, scope, replayTraceId, discountDate) : replayRequired) return "conflict";
  await saveDisposition(client, session, item, { id, status, now, replayTraceId });
  return "saved";
}

async function saveDisposition(client: Database, session: DemoSession, item: DispositionItem, change: {
  id: string; status: TerminalStatus; now: Date; replayTraceId?: string;
}) {
  const { id, status, replayTraceId, now } = change;
  await disposeRating(client, session, id, status);
  if (item.reason === "response_feedback") return;
  await client.query(`INSERT INTO desk_review_dispositions (workspace_id, center_id, review_id, staff_id, status, replay_trace_id)
    VALUES ($1, $2, $3, $4, $5, $6)`, [session.workspaceId, session.centerId, id, session.actorId, status, replayTraceId ?? null]);
  if (item.has_handoff) await closeHandoff(client, session, id, now);
}

export async function exchangeForReplay(client: Database, session: DemoSession, id: string) {
  const { rows } = await client.query<{ question: string; conversationId: string; actorId: string; trace: unknown }>(`
    SELECT question, conversation_id AS "conversationId", trace, actor_id AS "actorId" FROM desk_exchanges
    WHERE (workspace_id, center_id, id) = ($1, $2, $3)`, [session.workspaceId, session.centerId, id]);
  const row = rows[0];
  return row ? { ...row, trace: traceResponse.parse(row.trace) } : null;
}

export async function saveReplay(client: Database, session: DemoSession, originalTraceId: string, trace: ExecutionTrace) {
  await client.query(`INSERT INTO desk_replays (workspace_id, center_id, original_trace_id, replay_trace_id, trace)
    VALUES ($1, $2, $3, $4, $5::jsonb)`, [session.workspaceId, session.centerId, originalTraceId, trace.id, trace]);
}

export async function operatorMetrics(client: Database, session: DemoSession, now: Date) {
  const { rows } = await client.query<{ pendingReviews: number; events: unknown }>(`
    WITH event_counts AS (
      SELECT trace->'response'->>'intent' AS topic, trace->'response'->>'outcome' AS outcome, count(*)::int AS count
      FROM desk_exchanges WHERE (workspace_id, center_id) = ($1, $2)
      GROUP BY topic, outcome
    )
    , open_reviews AS (SELECT reason FROM (${reviewScope}) scoped WHERE status = 'pending')
    SELECT (SELECT count(*)::int FROM open_reviews) AS "pendingReviews",
      (SELECT count(*)::int FROM open_reviews WHERE reason LIKE 'discounts_%' OR reason IN ('missing_policy', 'unsupported')) AS "openGaps",
      coalesce(jsonb_agg(jsonb_build_object('topic', topic, 'outcome', outcome, 'count', count, 'origin', 'observed')
        ORDER BY topic, outcome), '[]'::jsonb) AS events FROM event_counts`, [session.workspaceId, session.centerId, now]);
  return metricsResponse.parse(rows[0]);
}
