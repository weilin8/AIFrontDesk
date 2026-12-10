import type { ApprovalProposal } from "../contracts/human-approval.ts";
import { reviewedMessageAllowed } from "../domain/safety/parent-request.ts";
import type { RequestContext } from "../domain/request-context.ts";
import type { ReadTools } from "./read-tools.ts";

export function phaseThreeApprovalValidator(reads: ReadTools) {
  return async (context: RequestContext, proposal: ApprovalProposal) => {
    if (proposal.kind === "review") return reviewedMessageAllowed(proposal.message) ? "allowed" as const : "restricted" as const;
    const source = proposal.sources.find(candidate => candidate.type === "tour_slot" && candidate.recordId === proposal.slotId);
    if (!source) return "restricted" as const;
    const result = await reads.tourAvailability(context, { onDate: source.effectiveFrom });
    if (result.status !== "ok") return result.status === "forbidden" ? "restricted" as const : "stale" as const;
    const current = result.sources.some(candidate => candidate.recordId === source.recordId && candidate.version === source.version);
    const slot = result.data.some(candidate => candidate.slotId === proposal.slotId);
    return current && slot ? "allowed" as const : "stale" as const;
  };
}
