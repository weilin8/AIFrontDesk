import { randomUUID } from "node:crypto";
import type pg from "pg";
import { agentResponse, type AgentAnswer } from "../contracts/api.ts";
import { approvalProposal, approvalResolution } from "../contracts/human-approval.ts";
import { bookingReceipt } from "../contracts/tools.ts";
import type { SourceRef } from "../contracts/sources.ts";
import type { DemoSession } from "../domain/demo-session.ts";
import type { Database } from "./demo-workspaces.ts";

export async function pendingAction(db: Database, session: DemoSession, id: string) {
  const { rows } = await db.query<{ conversationId: string; requesterId: string; proposal: unknown; resolution: unknown }>(`
    SELECT conversation_id AS "conversationId", requester_id AS "requesterId", proposal, resolution
    FROM desk_approvals a WHERE (a.workspace_id, a.center_id, a.id) = ($1, $2, $3)
    AND (($4 = 'parent' AND proposal->>'kind' = 'tour' AND requester_id = $5
        AND (a.resolution IS NOT NULL OR NOT EXISTS (
          SELECT 1 FROM desk_exchanges current_offer JOIN desk_exchanges newer
            ON (current_offer.workspace_id, current_offer.center_id, current_offer.conversation_id) =
              (newer.workspace_id, newer.center_id, newer.conversation_id)
          WHERE (current_offer.workspace_id, current_offer.center_id, current_offer.id) = ($1, $2, $3)
            AND newer.sequence > current_offer.sequence AND newer.trace->'response'->>'outcome' = 'confirmation_required'
        )))
      OR ($4 = 'staff' AND proposal->>'kind' = 'review'))`,
  [session.workspaceId, session.centerId, id, session.role, session.actorId]);
  const row = rows[0];
  return row ? {
    ...row, proposal: approvalProposal.parse(row.proposal),
    resolution: row.resolution === null ? null : approvalResolution.parse(row.resolution),
  } : null;
}

export async function storedActionResult(db: Database, session: DemoSession, id: string) {
  const { rows } = await db.query<{ response: unknown }>(`
    SELECT response FROM desk_action_results WHERE (workspace_id, center_id, approval_id) = ($1, $2, $3)`,
  [session.workspaceId, session.centerId, id]);
  return rows[0] ? agentResponse.parse(rows[0].response) : null;
}

export async function saveActionResult(db: Database, session: DemoSession, conversationId: string, id: string, response: AgentAnswer) {
  const { rows } = await db.query<{ response: unknown }>(`
    INSERT INTO desk_action_results (workspace_id, center_id, conversation_id, approval_id, response)
    VALUES ($1, $2, $3, $4, $5::jsonb)
    ON CONFLICT (workspace_id, center_id, approval_id) DO UPDATE SET response = desk_action_results.response
    RETURNING response`, [session.workspaceId, session.centerId, conversationId, id, JSON.stringify(response)]);
  return agentResponse.parse(rows[0]?.response);
}

export async function completeTour(
  pool: pg.Pool, session: DemoSession, conversationId: string, approvalId: string, approvedSource: SourceRef,
) {
  const connection = await pool.connect();
  try {
    await connection.query("BEGIN");
    await connection.query(`SELECT 1 FROM desk_workspaces
      WHERE (id, center_id) = ($1, $2) FOR SHARE`, [session.workspaceId, session.centerId]);
    const existing = await storedActionResult(connection, session, approvalId);
    if (existing) {
      await connection.query("COMMIT");
      return existing;
    }
    const { rows } = await connection.query<{ data: unknown }>(`
      SELECT data FROM desk_operational_evidence
      WHERE (workspace_id, center_id, kind, record_id, version) = ($1, $2, 'tour_slot', $3, $4)
        AND effective_from = $5::date AND (effective_until IS NULL OR (now() AT TIME ZONE $6)::date < effective_until)
        AND fresh_until > now()
        AND version = (SELECT max(version) FROM desk_operational_evidence
          WHERE (workspace_id, center_id, kind, record_id) = ($1, $2, 'tour_slot', $3))
      ORDER BY version DESC LIMIT 1 FOR UPDATE`,
    [session.workspaceId, session.centerId, approvedSource.recordId, approvedSource.version, approvedSource.effectiveFrom, session.timezone]);
    const slot = bookingReceipt.omit({ bookingId: true }).safeParse(rows[0]?.data);
    if (!slot.success) {
      await connection.query("ROLLBACK");
      return null;
    }
    const receipt = { ...slot.data, bookingId: randomUUID() };
    const inserted = await connection.query(`
      INSERT INTO desk_bookings (workspace_id, center_id, approval_id, slot_id, booking_id, starts_at, time_zone)
      VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
    [session.workspaceId, session.centerId, approvalId, approvedSource.recordId, receipt.bookingId, receipt.startsAt, receipt.timeZone]);
    if (inserted.rowCount !== 1) {
      const concurrent = await storedActionResult(connection, session, approvalId);
      if (concurrent) {
        await connection.query("COMMIT");
        return concurrent;
      }
      await connection.query("ROLLBACK");
      return null;
    }
    const response: AgentAnswer = {
      outcome: "action_completed", intent: "tour", risk: "routine", reasonCode: "simulated_booking_created",
      message: "Your simulated tour is booked.", sources: [approvedSource], receipt,
    };
    const saved = await saveActionResult(connection, session, conversationId, approvalId, response);
    await connection.query("COMMIT");
    return saved;
  } catch (failure) {
    await connection.query("ROLLBACK");
    throw failure;
  } finally {
    connection.release();
  }
}
