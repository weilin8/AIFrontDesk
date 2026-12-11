import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { chatInput } from "../../../src/contracts/api.ts";
import { belowChatLimit, history, inWorkspace, latestIntent, openConversation, recordExchange } from "../../../src/adapters/postgres-chat.ts";
import { postgresApprovalStore } from "../../../src/adapters/postgres-approval.ts";
import { requestStaff } from "../../../src/adapters/postgres-handoff.ts";
import { postgresReadTools } from "../../../src/adapters/postgres-read-tools.ts";
import { humanApprovals } from "../../../src/application/human-approval.ts";
import { phaseThreeApprovalValidator } from "../../../src/application/phase-three-approval.ts";
import { frontDeskApprovalCheckpoint, runFrontDesk } from "../../../src/workflow/front-desk-graph.ts";
import { handle, json, problem, readInput, signedSession } from "../desk-http.ts";
import { configuredModel, db, deskAvailability, deskClock } from "../desk-runtime.ts";

type Exchange = Awaited<ReturnType<typeof runFrontDesk>>;

async function startApproval(
  exchange: Exchange,
  scope: { pool: ReturnType<typeof db>["pool"]; checkpointer: ReturnType<typeof db>["checkpointer"]; reads: ReturnType<typeof postgresReadTools>;
    session: NonNullable<Awaited<ReturnType<typeof signedSession>>>; conversationId: string },
) {
  if (!exchange.approval) return;
  const requestContext = { ...scope.session, conversationId: scope.conversationId, clock: deskClock() };
  const service = humanApprovals(
    postgresApprovalStore(scope.pool), frontDeskApprovalCheckpoint(scope.checkpointer), phaseThreeApprovalValidator(scope.reads),
  );
  const outcome = await service.start(requestContext, exchange.approval);
  if (outcome === "pending") return;
  exchange.trace.response = {
    outcome: "failed", intent: exchange.trace.response.intent, risk: exchange.trace.response.risk,
    reasonCode: `handoff_${outcome}`, sources: exchange.trace.response.sources,
    message: "I couldn’t save this request. Please try again.",
  };
}

export async function POST(request: NextRequest) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "parent") return problem(401, "unauthorized");
    const input = await readInput(request, chatInput);
    if (!input) return problem(400, "invalid_input");
    const id = input.conversationId ?? randomUUID();
    const { pool, checkpointer } = db();
    const opened = await inWorkspace(pool, session, async client => {
      if (!await belowChatLimit(client, session)) return problem(429, "unavailable");
      if (!await openConversation(client, session, id, Boolean(input.conversationId))) return problem(404, "not_found");
      return { priorIntent: await latestIntent(client, session, id) };
    }, true);
    if (opened instanceof Response) return opened;
    if (!opened) return problem(404, "not_found");
    const exchangeId = randomUUID();
    const clock = deskClock();
    const reads = postgresReadTools(pool);
    const exchange = await runFrontDesk({
      id: exchangeId, conversationId: id, question: input.message, priorIntent: opened.priorIntent,
      session, checkpointer, model: configuredModel(), reads, clock,
    });
    await startApproval(exchange, { pool, checkpointer, reads, session, conversationId: id });
    return await inWorkspace(pool, session, async client => {
      const desk = deskAvailability();
      await recordExchange(client, session, id, exchange);
      if (exchange.trace.response.reasonCode === "staff_requested") {
        await requestStaff(client, session, id, exchangeId, desk);
      }
      return json(await history(client, session, id, desk));
    }, true) ?? problem(404, "not_found");
  });
}
