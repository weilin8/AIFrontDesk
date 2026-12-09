import type pg from "pg";
import type { ApprovalRecord, ApprovalStore, ApprovalTransaction } from "../application/human-approval.ts";
import { approvalProposal } from "../contracts/human-approval.ts";
import type { RequestContext } from "../domain/request-context.ts";

interface ApprovalRow {
  requester_id: string;
  expires_at: Date;
  proposal: unknown;
  fingerprint: string;
  consumed: boolean;
}

function toRecord(id: string, row: ApprovalRow): ApprovalRecord {
  return {
    id, requesterId: row.requester_id, expiresAt: row.expires_at.toISOString(),
    fingerprint: row.fingerprint, proposal: approvalProposal.parse(row.proposal), consumed: row.consumed,
  };
}

function approvalTransaction(connection: pg.PoolClient, context: RequestContext, id: string): ApprovalTransaction {
  const { workspaceId, centerId, conversationId, actorId } = context;
  const key = [workspaceId, centerId, conversationId, id];
  return {
    async find() {
      const { rows } = await connection.query<ApprovalRow>(`
        SELECT requester_id, expires_at, proposal, fingerprint, resolution IS NOT NULL AS consumed
        FROM desk_approvals WHERE (workspace_id, center_id, conversation_id, id) = ($1, $2, $3, $4)`, key);
      const row = rows[0];
      return row ? toRecord(id, row) : null;
    },
    async create({ expiresAt, proposal }) {
      const { rows } = await connection.query<ApprovalRow>(`
        INSERT INTO desk_approvals (workspace_id, center_id, conversation_id, id, requester_id, expires_at, proposal, fingerprint)
        VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, encode(sha256(convert_to($8, 'UTF8')), 'hex'))
        RETURNING requester_id, expires_at, proposal, fingerprint, false AS consumed`,
        [...key, actorId, expiresAt, JSON.stringify(proposal), JSON.stringify([...key, actorId, expiresAt, proposal])]);
      const row = rows[0];
      if (!row) throw new Error("Approval insert did not return its record");
      return toRecord(id, row);
    },
    async consume(resolution) {
      const result = await connection.query(`
        UPDATE desk_approvals SET resolution = $5::jsonb, decided_by = $6
        WHERE (workspace_id, center_id, conversation_id, id) = ($1, $2, $3, $4) AND resolution IS NULL`,
        [...key, JSON.stringify(resolution), actorId]);
      if (result.rowCount !== 1) throw new Error("Approval consume did not update the pending record");
    },
  };
}

async function lockActor(connection: pg.PoolClient, context: RequestContext) {
  const result = await connection.query(`
    SELECT 1 FROM desk_workspaces w JOIN desk_sessions s ON (s.workspace_id, s.center_id) = (w.id, w.center_id)
    WHERE (w.id, w.center_id, s.actor_id, s.role) = ($1, $2, $3, $4)
      AND w.expires_at > now()
    FOR KEY SHARE OF w, s`,
    [context.workspaceId, context.centerId, context.actorId, context.role]);
  return result.rowCount === 1;
}

export function postgresApprovalStore(pool: pg.Pool): ApprovalStore {
  return {
    async lock(context, id, work) {
      const connection = await pool.connect();
      try {
        await connection.query("BEGIN");
        if (!await lockActor(connection, context)) {
          await connection.query("ROLLBACK");
          return "forbidden";
        }
        const lock = JSON.stringify([context.workspaceId, context.centerId, id]);
        await connection.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [lock]);
        const result = await work(approvalTransaction(connection, context, id));
        await connection.query("COMMIT");
        return result;
      } catch (failure) {
        await connection.query("ROLLBACK");
        throw failure;
      } finally {
        connection.release();
      }
    },
  };
}
