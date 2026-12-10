import type { NextRequest } from "next/server";
import { approvalDecision, agentResponse, parentAnswerView, parentConfirmation, resourceParams, type AgentAnswer } from "../../../../../src/contracts/api.ts";
import type { HumanDecision } from "../../../../../src/contracts/human-approval.ts";
import { inWorkspace } from "../../../../../src/adapters/postgres-chat.ts";
import { completeTour, pendingAction, saveActionResult, storedActionResult } from "../../../../../src/adapters/postgres-actions.ts";
import { postgresApprovalStore } from "../../../../../src/adapters/postgres-approval.ts";
import { postgresReadTools } from "../../../../../src/adapters/postgres-read-tools.ts";
import { humanApprovals } from "../../../../../src/application/human-approval.ts";
import { phaseThreeApprovalValidator } from "../../../../../src/application/phase-three-approval.ts";
import { frontDeskApprovalCheckpoint } from "../../../../../src/workflow/front-desk-graph.ts";
import { handle, json, problem, readInput, signedSession } from "../../../desk-http.ts";
import { db, deskClock } from "../../../desk-runtime.ts";

type Session = NonNullable<Awaited<ReturnType<typeof signedSession>>>;

function sameDecision(stored: unknown, requested: HumanDecision) {
  return JSON.stringify(stored) === JSON.stringify(requested);
}

async function finalize(session: Session, action: NonNullable<Awaited<ReturnType<typeof pendingAction>>>, id: string, decision: HumanDecision) {
  const database = db();
  if (action.proposal.kind === "tour" && decision.kind === "tour" && decision.input.decision === "confirm") {
    const proposal = action.proposal;
    const source = proposal.sources.find(candidate => candidate.type === "tour_slot" && candidate.recordId === proposal.slotId);
    return source ? completeTour(database.pool, session, action.conversationId, id, source) : null;
  }
  if (action.proposal.kind === "tour") {
    const response: AgentAnswer = {
      outcome: "rejected", intent: "tour", risk: "routine", reasonCode: "parent_cancelled",
      message: "The simulated tour was cancelled. No booking was created.", sources: action.proposal.sources,
    };
    return inWorkspace(database.pool, session, client => saveActionResult(client, session, action.conversationId, id, response), true);
  }
  const rejected = decision.input.decision === "reject";
  const message = decision.input.decision === "edit" ? decision.input.message : action.proposal.message;
  const response: AgentAnswer = rejected ? {
    outcome: "rejected", intent: "staff_review", risk: "sensitive", reasonCode: "staff_rejected",
    message: "Staff reviewed and rejected the request. No exception or action was approved.", sources: action.proposal.sources,
  } : {
    outcome: "answered", intent: "staff_review", risk: "sensitive", reasonCode: "staff_reviewed",
    message, sources: action.proposal.sources,
  };
  return inWorkspace(database.pool, session, client => saveActionResult(client, session, action.conversationId, id, agentResponse.parse(response)), true);
}

function requestedDecision(session: Session, input: unknown) {
  return (session.role === "parent" ? { kind: "tour", input } : { kind: "review", input }) as HumanDecision;
}

async function decide(session: Session, action: NonNullable<Awaited<ReturnType<typeof pendingAction>>>, id: string, decision: HumanDecision) {
  const database = db();
  const requestContext = { ...session, conversationId: action.conversationId, clock: deskClock() };
  const service = humanApprovals(
    postgresApprovalStore(database.pool), frontDeskApprovalCheckpoint(database.checkpointer),
    phaseThreeApprovalValidator(postgresReadTools(database.pool)),
  );
  const outcome = await service.decide(requestContext, id, decision);
  if (outcome === "approved" || outcome === "rejected") return true;
  const refreshed = await pendingAction(database.pool, session, id);
  return Boolean(refreshed?.resolution && sameDecision(refreshed.resolution.decision, decision));
}

async function replayedResult(session: Session, action: NonNullable<Awaited<ReturnType<typeof pendingAction>>>, id: string, decision: HumanDecision) {
  if (!action.resolution || !sameDecision(action.resolution.decision, decision)) return null;
  return storedActionResult(db().pool, session, id);
}

function decisionResponse(session: Session, answer: AgentAnswer) {
  return json(session.role === "parent" ? parentAnswerView(answer) : answer);
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const session = await signedSession(request);
    if (!session) return problem(401, "unauthorized");
    const parsedParams = resourceParams.safeParse(await context.params);
    if (!parsedParams.success) return problem(404, "not_found");
    const input = await readInput(request, session.role === "parent" ? parentConfirmation : approvalDecision);
    if (!input) return problem(400, "invalid_input");
    const decision = requestedDecision(session, input);
    const { id } = parsedParams.data;
    const action = await pendingAction(db().pool, session, id);
    if (!action) return problem(404, "not_found");
    const existing = await replayedResult(session, action, id, decision);
    if (existing) return decisionResponse(session, existing);
    if (!await decide(session, action, id, decision)) return problem(409, "conflict");
    const response = await finalize(session, action, id, decision);
    return response ? decisionResponse(session, response) : problem(409, "conflict");
  });
}
