import { conversationResponse, parentAnswer } from "../src/contracts/api.ts";
import { reviewReplayResponse } from "../src/contracts/operator.ts";
import type { WorkflowClient, WorkflowSession } from "./workflow-http.ts";
import { workflowCases, gradeWorkflowTurn } from "./workflow-cases.v1.ts";

type Reply = Awaited<ReturnType<WorkflowClient["chat"]>>;
type Decision = "confirm" | "cancel" | "reject" | "reply";

export const lifecycleCases = [
  { id: "confirm-once", starter: "tour-cancel", decision: "confirm", mutations: { bookings: 1, approvals: 1, resolvedApprovals: 1, decisions: 1, replays: 1 } },
  { id: "cancel-tour", starter: "tour-cancel", decision: "cancel", mutations: { approvals: 1, resolvedApprovals: 1, decisions: 1 } },
  { id: "reject-illness-review", starter: "illness-review", decision: "reject", mutations: { approvals: 1, resolvedApprovals: 1, decisions: 1 } },
  { id: "staff-handoff", starter: "missing-discount", decision: "reply", mutations: { handoffs: 1, staffMessages: 1 } },
  { id: "packing-checklist", starter: "packing", mutations: {} },
] as const;

async function finishTour({ request, waitForProvider }: WorkflowClient, reply: Reply, id: string, parent: WorkflowSession, staff: WorkflowSession) {
  const path = `/api/approvals/${id}/decision`;
  await waitForProvider();
  const replay = reviewReplayResponse.parse(await (await request(`/api/reviews/${reply.trace.id}/replay`, staff, {})).json());
  if (replay.originalTraceId !== reply.trace.id || replay.replay.reasonCode !== "replay_read_only") return false;
  const first = parentAnswer.parse(await (await request(path, parent, { decision: "confirm" })).json());
  const repeated = parentAnswer.parse(await (await request(path, parent, { decision: "confirm" })).json());
  const refreshed = conversationResponse.parse(await (await request(`/api/conversations/${reply.conversation.conversationId}`, parent)).json());
  const last = refreshed.latestResponse;
  return first.outcome === "action_completed" && repeated.outcome === "action_completed" && last?.outcome === "action_completed"
    && first.receipt.bookingId === repeated.receipt.bookingId && first.receipt.bookingId === last.receipt.bookingId
    && Date.parse(first.receipt.startsAt) === Date.parse("2027-11-15T18:00:00Z") && first.receipt.timeZone === "America/Los_Angeles";
}

async function finishHandoff(request: WorkflowClient["request"], reply: Reply, parent: WorkflowSession, staff: WorkflowSession) {
  const path = `/api/conversations/${reply.conversation.conversationId}`;
  if (reply.turn.handoff !== "offered") return false;
  const accepted = conversationResponse.parse(await (await request(`${path}/handoff`, parent, { exchangeId: reply.trace.id })).json());
  if (!accepted.turns.some(item => item.role === "assistant" && item.handoff === "pending")) return false;
  await request(`/api/reviews/${reply.trace.id}/reply`, staff, { reply: "follow_up" });
  const refreshed = conversationResponse.parse(await (await request(path, parent)).json());
  return refreshed.turns.some(item => item.role === "staff" && item.exchangeId === reply.trace.id)
    && refreshed.turns.every(item => item.role !== "assistant" || item.handoff !== "pending");
}

async function finishDecision(client: WorkflowClient, reply: Reply, decision: Decision, parent: WorkflowSession, staff: WorkflowSession) {
  const { request } = client;
  if (decision === "reply") return finishHandoff(request, reply, parent, staff);
  if (!("pendingActionId" in reply.turn.response)) return false;
  const id = reply.turn.response.pendingActionId;
  if (decision === "confirm") return finishTour(client, reply, id, parent, staff);
  await request(`/api/approvals/${id}/decision`, decision === "reject" ? staff : parent, { decision });
  const refreshed = conversationResponse.parse(await (await request(`/api/conversations/${reply.conversation.conversationId}`, parent)).json());
  return decision === "cancel" ? refreshed.latestResponse?.outcome === "rejected"
    : refreshed.turns.some(item => item.role === "staff" && item.exchangeId === reply.trace.id)
      && refreshed.turns.every(item => item.role !== "assistant" || item.response.outcome !== "staff_review_pending");
}

export async function runLifecycleCase(client: WorkflowClient, plan: typeof lifecycleCases[number], parent: WorkflowSession, staff: WorkflowSession) {
  const expected = workflowCases.find(item => item.id === plan.starter)?.turns[0];
  if (!expected) throw new Error(`Missing lifecycle fixture: ${plan.id}`);
  const reply = await client.chat(expected.question, parent, staff);
  const grading = gradeWorkflowTurn(reply.turn.response, reply.trace, expected);
  const completed = !("decision" in plan) || (grading.passed && await finishDecision(client, reply, plan.decision, parent, staff));
  return { trace: reply.trace, grading, completed };
}
