import { approvalStart, humanDecision, type ApprovalProposal, type ApprovalResolution, type ApprovalStart, type HumanDecision } from "../contracts/human-approval.ts";
import { opaqueId } from "../contracts/sources.ts";
import { approvalExpired, canDecideApproval } from "../domain/action-guards/approval.ts";
import type { RequestContext } from "../domain/request-context.ts";

export interface ApprovalRecord extends ApprovalStart {
  requesterId: string;
  fingerprint: string;
  consumed: boolean;
}

export interface ApprovalTransaction {
  find(): Promise<ApprovalRecord | null>;
  create(start: ApprovalStart): Promise<ApprovalRecord>;
  consume(resolution: ApprovalResolution): Promise<void>;
}

export interface ApprovalStore {
  lock<Result>(context: RequestContext, id: string, work: (transaction: ApprovalTransaction) => Promise<Result>): Promise<Result | "forbidden">;
}

export interface ApprovalCheckpoint {
  pause(context: RequestContext, approval: ApprovalRecord): Promise<boolean>;
  resume(context: RequestContext, approval: ApprovalRecord, resolution: ApprovalResolution): Promise<boolean>;
}

type Validation = "allowed" | "stale" | "restricted";
type ApprovalFailure = Exclude<Validation, "allowed"> | "invalid" | "forbidden" | "expired" | "conflict";
export type ApprovalStartOutcome = "pending" | ApprovalFailure;
export type ApprovalDecisionOutcome = "approved" | "rejected" | "not_found" | ApprovalFailure;
export type ValidateApproval = (context: RequestContext, proposal: ApprovalProposal) => Promise<Validation>;

export function approvalFingerprint(context: RequestContext, start: ApprovalStart) {
  return JSON.stringify([
    context.workspaceId, context.centerId, context.conversationId, start.id,
    context.actorId, new Date(start.expiresAt).toISOString(), start.proposal,
  ]);
}

function sameStart(record: ApprovalRecord, start: ApprovalStart, requesterId: string) {
  return record.requesterId === requesterId && record.expiresAt === start.expiresAt &&
    JSON.stringify(record.proposal) === JSON.stringify(start.proposal);
}

function toResolution(context: RequestContext, decision: HumanDecision): ApprovalResolution {
  const choice = decision.input.decision;
  return { actorId: context.actorId, decision, status: choice === "cancel" || choice === "reject" ? "rejected" : "approved" };
}

function candidateProposal(approval: ApprovalRecord, decision: HumanDecision): ApprovalProposal {
  if (approval.proposal.kind === "review" && decision.kind === "review" && decision.input.decision === "edit") {
    return { ...approval.proposal, message: decision.input.message };
  }
  return approval.proposal;
}

class CheckpointConflict extends Error {}

export function humanApprovals(store: ApprovalStore, checkpoint: ApprovalCheckpoint, validate: ValidateApproval) {
  async function start(context: RequestContext, input: unknown): Promise<ApprovalStartOutcome> {
    const parsed = approvalStart.safeParse(input);
    if (!parsed.success) return "invalid";
    if (context.role !== "parent") return "forbidden";
    const start = { ...parsed.data, expiresAt: new Date(parsed.data.expiresAt).toISOString() };
    return store.lock(context, start.id, async transaction => {
      if (approvalExpired(context, start.expiresAt)) return "expired";
      const current = await transaction.find();
      if (current && (!sameStart(current, start, context.actorId) || current.consumed)) return "conflict";
      const allowed = await validate(context, start.proposal);
      if (allowed !== "allowed") return allowed;
      if (approvalExpired(context, start.expiresAt)) return "expired";
      const approval = current ?? await transaction.create(start);
      if (!await checkpoint.pause(context, approval)) throw new CheckpointConflict("Approval checkpoint conflicts with the pending record");
      return "pending";
    }).catch((failure: unknown) => {
      if (failure instanceof CheckpointConflict) return "conflict";
      throw failure;
    });
  }

  async function decide(context: RequestContext, id: string, input: unknown): Promise<ApprovalDecisionOutcome> {
    const parsed = humanDecision.safeParse(input);
    if (!parsed.success || !opaqueId.safeParse(id).success) return "invalid";
    const decision = parsed.data;
    return store.lock(context, id, async transaction => {
      const approval = await transaction.find();
      if (!approval) return "not_found";
      if (!canDecideApproval(context, { kind: approval.proposal.kind, requesterId: approval.requesterId }, decision.kind)) return "forbidden";
      if (approval.consumed) return "conflict";
      if (approvalExpired(context, approval.expiresAt)) return "expired";
      const resolution = toResolution(context, decision);
      if (resolution.status === "approved") {
        const allowed = await validate(context, candidateProposal(approval, decision));
        if (allowed !== "allowed") return allowed;
        if (approvalExpired(context, approval.expiresAt)) return "expired";
      }
      if (!await checkpoint.resume(context, approval, resolution)) return "conflict";
      await transaction.consume(resolution);
      return resolution.status;
    });
  }

  return { start, decide };
}
