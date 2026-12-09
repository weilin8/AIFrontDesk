import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { chatInput } from "../../../src/contracts/api.ts";
import { belowChatLimit, history, inWorkspace, openConversation, recordExchange } from "../../../src/adapters/postgres-chat.ts";
import { policyStore } from "../../../src/adapters/postgres-policy.ts";
import { runHours } from "../../../src/workflow/hours-graph.ts";
import { handle, json, problem, readInput, signedSession } from "../desk-http.ts";
import { configuredModel, db } from "../desk-runtime.ts";

export async function POST(request: NextRequest) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "parent") return problem(401, "unauthorized");
    const input = await readInput(request, chatInput);
    if (!input) return problem(400, "invalid_input");
    const id = input.conversationId ?? randomUUID();
    const { pool, checkpointer } = db();
    return await inWorkspace(pool, session, async client => {
      if (!await belowChatLimit(client, session)) return problem(429, "unavailable");
      if (!await openConversation(client, session, id, Boolean(input.conversationId))) return problem(404, "not_found");
      const exchange = await runHours({
        id: randomUUID(), question: input.message, session, checkpointer,
        model: configuredModel(), policy: policyStore(client),
        clock: { now: () => new Date(), milliseconds: () => Math.trunc(performance.now()) },
      });
      await recordExchange(client, session, id, exchange);
      return json(await history(client, session, id));
    }, true) ?? problem(404, "not_found");
  });
}
