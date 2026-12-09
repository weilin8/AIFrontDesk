import type pg from "pg";
import { agentResponse, type Conversation } from "../contracts/api.ts";
import { traceResponse, type ExecutionTrace } from "../contracts/operator.ts";
import type { DemoSession } from "../domain/demo-session.ts";
import type { Database } from "./demo-workspaces.ts";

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

export async function history(db: Database, session: DemoSession, id: string): Promise<Conversation> {
  const { rows } = await db.query<{ question: string; trace: unknown; result: unknown }>(`SELECT recent.question, recent.trace, actions.response AS result FROM (
    SELECT question, trace, sequence FROM desk_exchanges WHERE (workspace_id, center_id, conversation_id, actor_id) = ($1, $2, $3, $4)
    ORDER BY sequence DESC LIMIT 20
  ) recent LEFT JOIN desk_action_results actions
    ON (actions.workspace_id, actions.center_id, actions.approval_id) = ($1, $2, (recent.trace->'response'->>'pendingActionId')::uuid)
  ORDER BY recent.sequence`, scope(session, id));
  const turns: Conversation["turns"] = [];
  let latestResponse: Conversation["latestResponse"] = null;
  for (const row of rows) {
    latestResponse = row.result ? agentResponse.parse(row.result) : traceResponse.parse(row.trace).response;
    turns.push({ role: "parent", message: row.question }, { role: "assistant", response: latestResponse });
  }
  return { conversationId: id, turns, latestResponse };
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
