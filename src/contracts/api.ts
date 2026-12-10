import { z } from "zod";
import { dateOnly, opaqueId, sourceRef, text } from "./sources.ts";
import { bookingReceipt } from "./tools.ts";

export const chatInput = z.strictObject({ conversationId: opaqueId.optional(), message: text });
export const approvalDecision = z.discriminatedUnion("decision", [
  z.strictObject({ decision: z.literal("approve") }),
  z.strictObject({ decision: z.literal("reject") }),
  z.strictObject({ decision: z.literal("edit"), message: text }),
]);
export const parentConfirmation = z.strictObject({ decision: z.enum(["confirm", "cancel"]) });
export const policyPublish = z.strictObject({
  expectedVersion: z.int().nonnegative(),
  title: z.string().trim().min(1).max(160),
  content: z.string().trim().min(1).max(10000),
  audience: z.enum(["parent", "staff", "all"]),
  effectiveFrom: dateOnly,
  effectiveUntil: dateOnly.nullable(),
}).refine(policy => policy.effectiveUntil === null || policy.effectiveFrom < policy.effectiveUntil);

export const apiError = z.strictObject({
  code: z.enum(["invalid_input", "unauthorized", "not_found", "conflict", "unavailable"]),
  requestId: opaqueId,
});
export const reviewListQuery = z.strictObject({
  status: z.enum(["pending", "resolved", "dismissed"]).optional(),
  cursor: opaqueId.optional(),
});
export const replayInput = z.strictObject({});
export const resourceParams = z.strictObject({ id: opaqueId });

export const agentOutcome = z.enum([
  "answered", "clarification_required", "confirmation_required", "staff_review_pending",
  "restricted", "urgent", "failed", "action_completed", "rejected",
]);

const response = z.strictObject({
  message: text,
  intent: z.string().min(1).max(80),
  risk: z.enum(["routine", "sensitive", "restricted", "urgent"]),
  sources: z.array(sourceRef),
  reasonCode: z.string().min(1).max(80),
});

export const agentResponse = z.discriminatedUnion("outcome", [
  response.extend({ outcome: z.literal("answered"), sources: z.array(sourceRef).min(1) }),
  response.extend({ outcome: z.enum(["clarification_required", "restricted", "urgent", "failed", "rejected"]) }),
  response.extend({
    outcome: z.enum(["confirmation_required", "staff_review_pending"]),
    pendingActionId: opaqueId,
  }),
  response.extend({ outcome: z.literal("action_completed"), receipt: bookingReceipt }),
]);

const turn = z.discriminatedUnion("role", [
  z.strictObject({ role: z.literal("parent"), message: text }),
  z.strictObject({ role: z.literal("assistant"), response: agentResponse }),
]);
export const conversationResponse = z.strictObject({
  conversationId: opaqueId,
  turns: z.array(turn),
  latestResponse: agentResponse.nullable(),
});

export const demoSignIn = z.strictObject({ accessCode: opaqueId });
export const demoSessionView = z.strictObject({ role: z.enum(["parent", "staff"]) });
export const hoursPolicyView = z.strictObject({ body: z.string(), source: sourceRef });
export const knowledgePolicyView = z.strictObject({ content: z.string(), source: sourceRef }).nullable();
export type Conversation = z.infer<typeof conversationResponse>;
export type AgentAnswer = z.infer<typeof agentResponse>;
export type HoursPolicyView = z.infer<typeof hoursPolicyView>;
export type PolicyPublication = z.infer<typeof policyPublish>;
export type KnowledgePolicyView = z.infer<typeof knowledgePolicyView>;
