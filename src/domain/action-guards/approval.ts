import type { RequestContext } from "../request-context.ts";

type ApprovalKind = "tour" | "review";

export function canDecideApproval(
  context: RequestContext,
  proposal: { kind: ApprovalKind; requesterId: string },
  decisionKind: ApprovalKind,
) {
  if (decisionKind !== proposal.kind) return false;
  return decisionKind === "tour"
    ? context.role === "parent" && context.actorId === proposal.requesterId
    : context.role === "staff";
}

export function approvalExpired(context: RequestContext, expiresAt: string) {
  return Date.parse(expiresAt) <= context.clock.now().getTime();
}
