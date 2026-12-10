import { responseRating, type RatingInput } from "../contracts/response-rating.ts";
import type { DemoSession } from "../domain/demo-session.ts";
import type { Database } from "./demo-workspaces.ts";

export interface RatingRow {
  rating: string;
  note: string | null;
  staffId: string;
  ratedAt: Date;
}

export function ratingView(row: RatingRow) {
  const { rating, note, staffId, ratedAt } = row;
  return responseRating.parse({ rating, staffId, ratedAt: ratedAt.toISOString(), ...(note === null ? {} : { note }) });
}

export async function saveRating(client: Database, session: DemoSession, conversationId: string, input: RatingInput) {
  const scope = [session.workspaceId, session.centerId, conversationId, input.exchangeId];
  const note = input.rating === "needs_improvement" ? input.note : null;
  await client.query(`
    INSERT INTO desk_response_ratings (workspace_id, center_id, exchange_id, staff_id, rating, note)
    SELECT workspace_id, center_id, id, $5, $6, $7 FROM desk_exchanges
    WHERE (workspace_id, center_id, conversation_id, id) = ($1, $2, $3, $4)
    ON CONFLICT (workspace_id, center_id, exchange_id) DO NOTHING`,
  [...scope, session.actorId, input.rating, note]);
  const { rows } = await client.query<RatingRow>(`
    SELECT f.staff_id AS "staffId", f.rated_at AS "ratedAt", f.rating, f.note
    FROM desk_response_ratings f JOIN desk_exchanges e
      ON (e.workspace_id, e.center_id, e.id) = (f.workspace_id, f.center_id, f.exchange_id)
    WHERE (e.workspace_id, e.center_id, e.conversation_id, e.id) = ($1, $2, $3, $4)`, scope);
  const saved = rows[0];
  if (!saved) return "missing";
  if (saved.rating !== input.rating || saved.note !== note || saved.staffId !== session.actorId) return "conflict";
  return ratingView(saved);
}

export async function disposeRating(client: Database, session: DemoSession, id: string, status: "resolved" | "dismissed") {
  await client.query(`UPDATE desk_response_ratings SET review_status = $4
    WHERE (workspace_id, center_id, exchange_id) = ($1, $2, $3)
      AND rating = 'needs_improvement' AND review_status IS NULL`, [session.workspaceId, session.centerId, id, status]);
}
