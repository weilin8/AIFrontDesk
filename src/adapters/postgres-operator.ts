import type { z } from "zod";
import type { reviewListQuery } from "../contracts/api.ts";
import { metricsResponse, reviewsResponse } from "../contracts/operator.ts";
import type { DemoSession } from "../domain/demo-session.ts";
import type { Database } from "./demo-workspaces.ts";

const pageSize = 20;
type TerminalStatus = "resolved" | "dismissed";

export async function reviewQueue(client: Database, session: DemoSession, query: z.infer<typeof reviewListQuery>) {
  const { rows } = await client.query<{ id: string; reason: string; sources: unknown; status: string; createdAt: Date }>(`
    SELECT id, reason, sources, status, created_at AS "createdAt" FROM desk_review_queue
    WHERE (workspace_id, center_id) = ($1, $2)
      AND ($3::text IS NULL OR status = $3)
      AND ($4::uuid IS NULL OR sequence < (SELECT sequence FROM desk_review_queue
        WHERE (workspace_id, center_id, id) = ($1, $2, $4)))
    ORDER BY sequence DESC LIMIT $5`,
  [session.workspaceId, session.centerId, query.status ?? null, query.cursor ?? null, pageSize + 1]);
  return reviewsResponse.parse({
    items: rows.slice(0, pageSize).map(row => ({ ...row, traceId: row.id, createdAt: row.createdAt.toISOString() })),
    nextCursor: rows.length > pageSize ? rows[pageSize - 1]?.id : null,
  });
}

export async function recordDisposition(client: Database, session: DemoSession, id: string, status: TerminalStatus) {
  const scope = [session.workspaceId, session.centerId, id];
  const { rows } = await client.query<{ status: string }>(
    "SELECT status FROM desk_review_queue WHERE (workspace_id, center_id, id) = ($1, $2, $3)", scope,
  );
  const current = rows[0]?.status;
  if (current === undefined) return "missing";
  if (current === status) return "saved";
  if (current !== "pending") return "conflict";
  await client.query(`INSERT INTO desk_review_dispositions (workspace_id, center_id, review_id, staff_id, status)
    VALUES ($1, $2, $3, $4, $5)`, [...scope, session.actorId, status]);
  return "saved";
}

export async function operatorMetrics(client: Database, session: DemoSession) {
  const { rows } = await client.query<{ pendingReviews: number; events: unknown }>(`
    WITH event_counts AS (
      SELECT trace->'response'->>'intent' AS topic, trace->'response'->>'outcome' AS outcome, count(*)::int AS count
      FROM desk_exchanges WHERE (workspace_id, center_id) = ($1, $2)
      GROUP BY topic, outcome
    )
    SELECT (SELECT count(*)::int FROM desk_review_queue
      WHERE (workspace_id, center_id) = ($1, $2) AND status = 'pending') AS "pendingReviews",
      coalesce(jsonb_agg(jsonb_build_object('topic', topic, 'outcome', outcome, 'count', count, 'origin', 'observed')
        ORDER BY topic, outcome), '[]'::jsonb) AS events FROM event_counts`, [session.workspaceId, session.centerId]);
  return metricsResponse.parse(rows[0]);
}
