import { staffReplies, staffReplyAllowed, type StaffFollowUp, type StaffReply } from "../contracts/handoff.ts";
import { canAskStaff } from "../application/staff-handoff.ts";
import { traceResponse } from "../contracts/operator.ts";
import type { DemoSession } from "../domain/demo-session.ts";
import type { Database } from "./demo-workspaces.ts";

export interface DeskAvailability {
  accepting: boolean;
  now: Date;
}

export async function requestStaff(
  db: Database, session: DemoSession, conversationId: string, exchangeId: string, desk: DeskAvailability,
) {
  const scope = [session.workspaceId, session.centerId, exchangeId];
  const { rows } = await db.query<{ trace: unknown; exists: boolean; closed: boolean }>(`
    SELECT e.trace, h.exchange_id IS NOT NULL AS exists, d.review_id IS NOT NULL AS closed
    FROM desk_exchanges e LEFT JOIN desk_staff_handoffs h
      ON (e.workspace_id, e.center_id, e.id) = (h.workspace_id, h.center_id, h.exchange_id)
    LEFT JOIN desk_review_dispositions d
      ON (e.workspace_id, e.center_id, e.id) = (d.workspace_id, d.center_id, d.review_id)
    WHERE (e.workspace_id, e.center_id, e.id, e.conversation_id, e.actor_id) = ($1, $2, $3, $4, $5)`,
  [...scope, conversationId, session.actorId]);
  const row = rows[0];
  if (!row) return "missing";
  if (row.exists) return "saved";
  if (row.closed || !canAskStaff(traceResponse.parse(row.trace).response)) return "conflict";
  if (!desk.accepting) return "unavailable";
  await db.query(`INSERT INTO desk_staff_handoffs (workspace_id, center_id, exchange_id, requested_at, expires_at)
    VALUES ($1, $2, $3, $4, $4::timestamptz + interval '1 day') ON CONFLICT DO NOTHING`, [...scope, desk.now]);
  return "saved";
}

export async function replyToHandoff(db: Database, session: DemoSession, id: string, reply: StaffReply, now: Date) {
  const { rows } = await db.query<{ reply_message: string | null; staff_id: string | null; follow_up: StaffFollowUp | null }>(`
    SELECT h.reply_message, h.staff_id, e.trace->'response'->>'staffFollowUp' AS follow_up FROM desk_staff_handoffs h
    JOIN desk_exchanges e ON (e.workspace_id, e.center_id, e.id) = (h.workspace_id, h.center_id, h.exchange_id)
    WHERE (h.workspace_id, h.center_id, h.exchange_id) = ($1, $2, $3)`,
  [session.workspaceId, session.centerId, id]);
  const row = rows[0];
  if (!row) return "missing";
  if ("reply" in reply && !staffReplyAllowed(reply.reply, row.follow_up ?? undefined)) return "conflict";
  const message = "message" in reply ? reply.message : staffReplies[reply.reply];
  if (row.reply_message === message && row.staff_id === session.actorId) return "saved";
  const saved = await db.query(`UPDATE desk_staff_handoffs SET replied_at = clock_timestamp(), reply_message = $5, staff_id = $4
    WHERE (workspace_id, center_id, exchange_id) = ($1, $2, $3)
      AND replied_at IS NULL AND closed_at IS NULL AND expires_at > $6`,
  [session.workspaceId, session.centerId, id, session.actorId, message, now]);
  return saved.rowCount === 1 ? "saved" : "conflict";
}

export async function closeHandoff(db: Database, session: DemoSession, id: string, now: Date) {
  await db.query(`UPDATE desk_staff_handoffs SET closed_at = $5, staff_id = $4
    WHERE (workspace_id, center_id, exchange_id) = ($1, $2, $3)
      AND closed_at IS NULL AND replied_at IS NULL AND expires_at > $5`,
  [session.workspaceId, session.centerId, id, session.actorId, now]);
}
