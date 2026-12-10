import { conversationLogDetail, conversationLogPage, type ConversationLogQuery } from "../contracts/conversation-log.ts";
import type { DemoSession } from "../domain/demo-session.ts";
import type { Database } from "./demo-workspaces.ts";
import { history } from "./postgres-chat.ts";
import type { DeskAvailability } from "./postgres-handoff.ts";
import { conversationReviews } from "./postgres-operator.ts";
import { ratingView, type RatingRow } from "./postgres-response-ratings.ts";

const pageSize = 20;

interface ListedConversation {
  id: string;
  firstQuestion: string | null;
  lastTurnAt: Date | null;
  latestOutcome: string | null;
}

export async function conversationLog(client: Database, session: DemoSession, query: ConversationLogQuery) {
  const { rows } = await client.query<ListedConversation>(`
    WITH conversations AS (
      SELECT c.id, first.question AS "firstQuestion", coalesce(first.sequence, 0) AS start_sequence,
        latest.created_at AS "lastTurnAt", latest.outcome AS "latestOutcome"
      FROM desk_conversations c
      LEFT JOIN LATERAL (
        SELECT e.sequence, e.question FROM desk_exchanges e
        WHERE (e.workspace_id, e.center_id, e.conversation_id) = (c.workspace_id, c.center_id, c.id)
        ORDER BY e.sequence LIMIT 1
      ) first ON true
      LEFT JOIN LATERAL (
        SELECT e.created_at, e.trace->'response'->>'outcome' AS outcome FROM desk_exchanges e
        WHERE (e.workspace_id, e.center_id, e.conversation_id) = (c.workspace_id, c.center_id, c.id)
        ORDER BY e.sequence DESC LIMIT 1
      ) latest ON true
      WHERE (c.workspace_id, c.center_id) = ($1, $2)
    )
    SELECT id, "firstQuestion", "lastTurnAt", "latestOutcome" FROM conversations
    WHERE ($3::uuid IS NULL OR (start_sequence, id) < (SELECT start_sequence, id FROM conversations WHERE id = $3))
      AND ($4::text IS NULL OR "latestOutcome" = $4)
    ORDER BY start_sequence DESC, id DESC LIMIT $5`,
  [session.workspaceId, session.centerId, query.cursor ?? null, query.outcome ?? null, pageSize + 1]);
  return conversationLogPage.parse({
    items: rows.slice(0, pageSize).map(row => ({ ...row, lastTurnAt: row.lastTurnAt?.toISOString() ?? null })),
    nextCursor: rows.length > pageSize ? rows[pageSize - 1]?.id : null,
  });
}

interface LoggedExchange {
  id: string;
  trace: unknown;
  createdAt: Date;
  rating: (Omit<RatingRow, "ratedAt"> & { ratedAt: string }) | null;
  replays: unknown;
}

async function logExchanges(client: Database, scope: string[]) {
  const { rows } = await client.query<LoggedExchange>(`
    SELECT e.id, e.trace, e.created_at AS "createdAt",
      CASE WHEN f.exchange_id IS NOT NULL THEN jsonb_build_object(
        'rating', f.rating, 'note', f.note, 'staffId', f.staff_id, 'ratedAt', f.rated_at
      ) ELSE NULL END AS rating,
      coalesce(replays.runs, '[]'::jsonb) AS replays
    FROM desk_exchanges e
    LEFT JOIN desk_response_ratings f
      ON (f.workspace_id, f.center_id, f.exchange_id) = (e.workspace_id, e.center_id, e.id)
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object(
        'trace', r.trace, 'createdAt', to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
        ORDER BY r.created_at, r.replay_trace_id) AS runs
      FROM desk_replays r WHERE (r.workspace_id, r.center_id, r.original_trace_id) = (e.workspace_id, e.center_id, e.id)
    ) replays ON true
    WHERE (e.workspace_id, e.center_id, e.conversation_id) = ($1, $2, $3)
    ORDER BY e.sequence`, scope);
  return rows;
}

export async function conversationDetail(client: Database, session: DemoSession, id: string, desk: DeskAvailability) {
  const scope = [session.workspaceId, session.centerId, id];
  const existing = await client.query("SELECT 1 FROM desk_conversations WHERE (workspace_id, center_id, id) = ($1, $2, $3)", scope);
  if (existing.rowCount !== 1) return null;
  const conversation = await history(client, session, id, desk);
  const reviews = await conversationReviews(client, session, id, desk.now);
  const rows = await logExchanges(client, scope);
  return conversationLogDetail.parse({
    conversation,
    exchanges: rows.map(row => ({
      trace: row.trace, createdAt: row.createdAt.toISOString(), replays: row.replays, review: reviews.get(row.id) ?? null,
      rating: row.rating ? ratingView({ ...row.rating, ratedAt: new Date(row.rating.ratedAt) }) : null,
    })),
  });
}
