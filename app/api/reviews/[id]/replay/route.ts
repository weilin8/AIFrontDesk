import { randomUUID } from "node:crypto";
import { MemorySaver } from "@langchain/langgraph";
import type { NextRequest } from "next/server";
import { replayInput, resourceParams } from "../../../../../src/contracts/api.ts";
import { reviewReplayResponse } from "../../../../../src/contracts/operator.ts";
import { inWorkspace } from "../../../../../src/adapters/postgres-chat.ts";
import { exchangeForReplay, saveReplay } from "../../../../../src/adapters/postgres-operator.ts";
import { postgresReadTools } from "../../../../../src/adapters/postgres-read-tools.ts";
import { runFrontDesk } from "../../../../../src/workflow/front-desk-graph.ts";
import { handle, json, problem, readInput, signedSession } from "../../../desk-http.ts";
import { configuredModel, db, deskClock } from "../../../desk-runtime.ts";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const params = resourceParams.safeParse(await context.params);
    const input = await readInput(request, replayInput);
    if (!params.success || !input) return problem(400, "invalid_input");
    const database = db();
    const original = await inWorkspace(database.pool, session, client => exchangeForReplay(client, session, params.data.id));
    if (!original) return problem(404, "not_found");
    const id = randomUUID();
    const replay = await runFrontDesk({
      id, conversationId: original.conversationId, question: original.question,
      session: { ...session, role: "parent", actorId: original.actorId },
      model: configuredModel(), reads: postgresReadTools(database.pool), checkpointer: new MemorySaver(),
      clock: deskClock(),
    });
    if (replay.trace.response.outcome === "staff_review_pending" || replay.trace.response.outcome === "confirmation_required" || replay.trace.response.outcome === "action_completed") {
      replay.trace.response = {
        outcome: "failed", intent: replay.trace.response.intent, risk: replay.trace.response.risk,
        reasonCode: "replay_read_only", message: "Read-only replay did not create an action.", sources: replay.trace.response.sources,
      };
    }
    await inWorkspace(database.pool, session, client => saveReplay(client, session, params.data.id, replay.trace), true);
    return json(reviewReplayResponse.parse({
      originalTraceId: params.data.id, replayTraceId: id,
      original: original.trace.response, replay: replay.trace.response,
    }));
  });
}
