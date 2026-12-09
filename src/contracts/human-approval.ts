import { z } from "zod";
import { approvalDecision, parentConfirmation } from "./api.ts";
import { instant, opaqueId, sourceRef, text } from "./sources.ts";

export const approvalProposal = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("tour"), slotId: opaqueId, sources: z.array(sourceRef).min(1) }),
  z.strictObject({ kind: z.literal("review"), message: text, sources: z.array(sourceRef) }),
]);

export const approvalStart = z.strictObject({
  id: opaqueId,
  expiresAt: instant,
  proposal: approvalProposal,
});

export const humanDecision = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("tour"), input: parentConfirmation }),
  z.strictObject({ kind: z.literal("review"), input: approvalDecision }),
]);

export type ApprovalProposal = z.infer<typeof approvalProposal>;
export type ApprovalStart = z.infer<typeof approvalStart>;
export type HumanDecision = z.infer<typeof humanDecision>;

export const approvalResolution = z.strictObject({
  actorId: z.string().min(1),
  decision: humanDecision,
  status: z.enum(["approved", "rejected"]),
});

export const approvalCheckpointState = z.strictObject({
  fingerprint: z.string().min(1).optional(),
  resolution: approvalResolution.optional(),
});

export type ApprovalResolution = z.infer<typeof approvalResolution>;
