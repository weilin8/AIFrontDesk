import type pg from "pg";
import { agentResponse, parentAnswerView, type Conversation, type ParentAnswer } from "../contracts/api.ts";
import { traceResponse, type ExecutionTrace } from "../contracts/operator.ts";
import type { DemoSession } from "../domain/demo-session.ts";
import type { Database } from "./demo-workspaces.ts";
import { projectedHandoff, type RecordedHandoff } from "../application/staff-handoff.ts";
import type { DeskAvailability } from "./postgres-handoff.ts";

function scope(session: DemoSession, id: string) {
  return [session.workspaceId, session.centerId, id, session.actorId];
}

export async function inWorkspace<T>(pool: pg.Pool, session: DemoSession, use: (db: Database) => Promise<T>, write = false) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rowCount } = await client.query(
      `SELECT 1 FROM desk_workspaces WHERE (id, center_id) = ($1, $2) AND expires_at > now() FOR ${write ? "UPDATE" : "SHARE"}`,
      [session.workspaceId, session.centerId],
    );
    const result = rowCount === 1 ? await use(client) : null;
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function openConversation(db: Database, session: DemoSession, id: string, existing: boolean) {
  const statement = existing
    ? "SELECT 1 FROM desk_conversations WHERE (workspace_id, center_id, id, actor_id) = ($1, $2, $3, $4)"
    : "INSERT INTO desk_conversations (workspace_id, center_id, id, actor_id) VALUES ($1, $2, $3, $4)";
  return (await db.query(statement, scope(session, id))).rowCount === 1;
}

export async function recordExchange(db: Database, session: DemoSession, conversationId: string, exchange: { question: string; trace: ExecutionTrace }) {
  await db.query(`INSERT INTO desk_exchanges (workspace_id, center_id, conversation_id, actor_id, id, question, trace)
    VALUES ($1, $2, $3, $4, $5, $6, $7)`, [...scope(session, conversationId), exchange.trace.id, exchange.question, exchange.trace]);
}

export async function latestIntent(db: Database, session: DemoSession, id: string) {
  const { rows } = await db.query<{ intent: string }>(`SELECT trace->'response'->>'intent' AS intent
    FROM desk_exchanges WHERE (workspace_id, center_id, conversation_id, actor_id) = ($1, $2, $3, $4)
      AND trace->'response'->>'outcome' <> 'acknowledged'
    ORDER BY sequence DESC LIMIT 1`, scope(session, id));
  return rows[0]?.intent;
}

interface TranscriptRow {
  question: string;
  trace: unknown;
  createdAt: Date;
  result: unknown;
  resultAt: Date | null;
  expiresAt: Date | null;
  disposition: string | null;
  handoffExpiresAt: Date | null;
  repliedAt: Date | null;
  closedAt: Date | null;
  replyMessage: string | null;
}

function handoffFromRow(row: TranscriptRow): RecordedHandoff | null {
  const { handoffExpiresAt: expiresAt, repliedAt, closedAt, replyMessage } = row;
  return expiresAt ? { expiresAt, repliedAt, closedAt, replyMessage } : null;
}

function staffTurn(exchangeId: string, message: string, sentAt: Date): Extract<Conversation["turns"][number], { role: "staff" }> {
  return { role: "staff", exchangeId, author: "Little Oaks staff", message, sentAt: sentAt.toISOString() };
}

function displayedAnswer(row: TranscriptRow, original: ExecutionTrace["response"], now: Date, replaced: boolean): ParentAnswer {
  if (row.result) {
    if (original.outcome === "staff_review_pending") {
      return { outcome: "closed", message: original.message };
    }
    return parentAnswerView(agentResponse.parse(row.result));
  }
  if (replaced) return { outcome: "closed", message: "A newer tour offer replaced this time." };
  if ("pendingActionId" in original && row.disposition) {
    return { outcome: "closed", message: "This request for staff review is closed." };
  }
  if ("pendingActionId" in original && row.expiresAt && row.expiresAt <= now) {
    return { outcome: "expired", message: original.outcome === "confirmation_required"
      ? "This tour offer expired. Ask for a new time if you’d like to visit."
      : "This staff review expired. Please contact the center office if you still need help." };
  }
  return parentAnswerView(original);
}

function transcript(rows: TranscriptRow[], id: string, desk: DeskAvailability): Conversation {
  const entries: { at: number; turn: Conversation["turns"][number] }[] = [];
  let latestResponse: ParentAnswer | null = null;
  const exchanges = rows.map(row => ({ row, trace: traceResponse.parse(row.trace) }));
  const latestTour = exchanges.findLast(({ trace }) => trace.response.outcome === "confirmation_required")?.trace.id;
  for (const { row, trace: { id: exchangeId, response: original } } of exchanges) {
    const replaced = original.outcome === "confirmation_required" && exchangeId !== latestTour;
    const response = displayedAnswer(row, original, desk.now, replaced);
    const handoff = projectedHandoff(original, handoffFromRow(row), desk.accepting, Boolean(row.disposition), desk.now);
    const staffFollowUp = handoff && "staffFollowUp" in original ? original.staffFollowUp : undefined;
    const at = row.createdAt.getTime();
    entries.push({ at, turn: { role: "parent", exchangeId, message: row.question } });
    entries.push({ at, turn: { role: "assistant", exchangeId, response, handoff, staffFollowUp } });
    latestResponse = response;
    if (original.outcome === "staff_review_pending" && row.resultAt) {
      const result = agentResponse.parse(row.result);
      entries.push({ at: row.resultAt.getTime(), turn: staffTurn(exchangeId, result.message, row.resultAt) });
      latestResponse = { outcome: "closed", message: "Staff completed this review." };
    }
    if (row.repliedAt && row.replyMessage) {
      entries.push({ at: row.repliedAt.getTime(), turn: staffTurn(exchangeId, row.replyMessage, row.repliedAt) });
    }
  }
  return { conversationId: id, turns: entries.sort((left, right) => left.at - right.at).map(entry => entry.turn), latestResponse };
}

export async function history(db: Database, session: DemoSession, id: string, desk: DeskAvailability): Promise<Conversation> {
  const { rows } = await db.query<TranscriptRow>(`
    SELECT e.question, e.trace, e.created_at AS "createdAt", r.response AS result, r.created_at AS "resultAt",
      a.expires_at AS "expiresAt", d.status AS disposition,
      h.expires_at AS "handoffExpiresAt", h.replied_at AS "repliedAt", h.closed_at AS "closedAt", h.reply_message AS "replyMessage"
    FROM desk_exchanges e
    LEFT JOIN desk_approvals a
      ON (a.workspace_id, a.center_id, a.id) = (e.workspace_id, e.center_id, (e.trace->'response'->>'pendingActionId')::uuid)
    LEFT JOIN desk_action_results r ON (r.workspace_id, r.center_id, r.approval_id) = (a.workspace_id, a.center_id, a.id)
    LEFT JOIN desk_review_dispositions d ON (d.workspace_id, d.center_id, d.review_id) = (e.workspace_id, e.center_id, e.id)
    LEFT JOIN desk_staff_handoffs h ON (h.workspace_id, h.center_id, h.exchange_id) = (e.workspace_id, e.center_id, e.id)
    WHERE (e.workspace_id, e.center_id, e.conversation_id) = ($1, $2, $3) AND ($4::uuid IS NULL OR e.actor_id = $4)
    ORDER BY e.sequence`, [session.workspaceId, session.centerId, id, session.role === "parent" ? session.actorId : null]);
  return transcript(rows, id, desk);
}

export async function recentTraces(db: Database, session: DemoSession) {
  const { rows } = await db.query<{ trace: unknown }>(`SELECT trace FROM desk_exchanges
    WHERE (workspace_id, center_id) = ($1, $2) ORDER BY sequence DESC LIMIT 10`, [session.workspaceId, session.centerId]);
  return rows.map(row => traceResponse.parse(row.trace));
}

export async function belowChatLimit(db: Database, session: DemoSession) {
  const { rows } = await db.query<{ allowed: boolean }>(`SELECT count(*) < 12 AS allowed FROM desk_exchanges
    WHERE (workspace_id, center_id) = ($1, $2) AND created_at > now() - interval '1 minute'`,
    [session.workspaceId, session.centerId]);
  return rows[0]?.allowed === true;
}
