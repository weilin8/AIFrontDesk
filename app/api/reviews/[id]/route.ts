import type { NextRequest } from "next/server";
import { resourceParams } from "../../../../src/contracts/api.ts";
import { reviewDetail } from "../../../../src/contracts/operator.ts";
import { pendingAction } from "../../../../src/adapters/postgres-actions.ts";
import { history, inWorkspace } from "../../../../src/adapters/postgres-chat.ts";
import { exchangeForReplay, queueItem } from "../../../../src/adapters/postgres-operator.ts";
import { safeReviewedMessages } from "../../../../src/domain/safety/parent-request.ts";
import { handle, json, problem, signedSession } from "../../desk-http.ts";
import { db, deskAvailability } from "../../desk-runtime.ts";

function reviewedDraft(id: string, draft: string) {
  const allowedEdit = draft === safeReviewedMessages[0] ? safeReviewedMessages[1] : draft;
  return { id, draft, allowedEdit };
}

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const session = await signedSession(request);
    if (session?.role !== "staff") return problem(401, "unauthorized");
    const params = resourceParams.safeParse(await context.params);
    if (!params.success) return problem(400, "invalid_input");
    const { id } = params.data;
    const desk = deskAvailability();
    const detail = await inWorkspace(db().pool, session, async client => {
      const item = await queueItem(client, session, id, desk.now);
      if (!item) return null;
      const exchange = await exchangeForReplay(client, session, id);
      if (!exchange) return null;
      const conversation = await history(client, session, exchange.conversationId, desk);
      const candidate = conversation.turns.find(turn => turn.role === "assistant" && turn.exchangeId === id);
      const feedbackOnly = item.reason === "response_feedback";
      const action = !feedbackOnly && item.status === "pending" ? await pendingAction(client, session, id) : null;
      const approval = action?.proposal.kind === "review" ? reviewedDraft(id, action.proposal.message) : null;
      return reviewDetail.parse({
        item, conversation, trace: exchange.trace, approval,
        canReply: !feedbackOnly && candidate?.role === "assistant" && candidate.handoff === "pending",
      });
    });
    return detail ? json(detail) : problem(404, "not_found");
  });
}
