import { responseFeedPage, type ResponseFeedPage, type ResponseFeedQuery } from "../contracts/conversation-log.ts";
import type { DemoSession } from "../domain/demo-session.ts";
import type { Database } from "./demo-workspaces.ts";

const pageSize = 20;
type ResponseRow = Omit<ResponseFeedPage["items"][number], "createdAt"> & { createdAt: Date };

export async function responseFeed(client: Database, session: DemoSession, query: ResponseFeedQuery) {
  const { rows } = await client.query<ResponseRow>(`
    SELECT e.id, e.conversation_id AS "conversationId", e.question, e.created_at AS "createdAt", f.rating,
      e.trace->'response'->>'message' AS answer, e.trace->'response'->>'outcome' AS outcome
    FROM desk_exchanges e
    LEFT JOIN desk_response_ratings f ON (f.workspace_id, f.center_id, f.exchange_id) = (e.workspace_id, e.center_id, e.id)
    WHERE (e.workspace_id, e.center_id) = ($1, $2)
      AND ($3::uuid IS NULL OR e.sequence < (
        SELECT sequence FROM desk_exchanges WHERE (workspace_id, center_id, id) = ($1, $2, $3)
      ))
      AND ($4::text IS NULL OR e.trace->'response'->>'outcome' = $4)
      AND (NOT $5 OR f.rating IS NULL)
    ORDER BY e.sequence DESC LIMIT $6`,
  [session.workspaceId, session.centerId, query.cursor ?? null, query.outcome ?? null, query.unrated === "true", pageSize + 1]);
  return responseFeedPage.parse({
    items: rows.slice(0, pageSize).map(row => ({ ...row, createdAt: row.createdAt.toISOString() })),
    nextCursor: rows.length > pageSize ? rows[pageSize - 1]?.id : null,
  });
}
