import { z } from "zod";
import { agentOutcome, agentResponse, conversationResponse } from "./api.ts";
import { negativeRating } from "./response-rating.ts";
import { instant, opaqueId, sourceRef } from "./sources.ts";

export const reviewItem = z.strictObject({
  id: opaqueId,
  traceId: opaqueId,
  reason: z.string().min(1).max(80),
  sources: z.array(sourceRef),
  status: z.enum(["pending", "resolved", "dismissed", "expired"]),
  createdAt: instant,
  feedback: negativeRating.optional(),
  question: z.string().min(1).max(2000).optional(),
  familyWaiting: z.boolean().optional(),
  timeSensitive: z.boolean().optional(),
});

export const reviewsResponse = z.strictObject({
  items: z.array(reviewItem),
  nextCursor: opaqueId.nullable(),
});

export const reviewDisposition = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("resolved"), replayTraceId: opaqueId.optional() }),
  z.strictObject({ status: z.literal("dismissed") }),
]);

export const reviewReplayResponse = z.strictObject({
  originalTraceId: opaqueId,
  replayTraceId: opaqueId,
  original: agentResponse,
  replay: agentResponse,
})
  .refine(result => result.originalTraceId !== result.replayTraceId)
  .refine(({ replay }) => !("pendingActionId" in replay) && !("receipt" in replay));

export const metricsResponse = z.strictObject({
  pendingReviews: z.int().nonnegative(),
  openGaps: z.int().nonnegative(),
  events: z.array(z.strictObject({
    topic: z.string().min(1).max(80),
    outcome: agentOutcome,
    count: z.int().nonnegative(),
    origin: z.enum(["demo_seed", "observed"]),
  })),
});

export const traceResponse = z.strictObject({
  id: opaqueId,
  modelVersion: z.string().min(1),
  promptVersion: z.string().min(1),
  graphVersion: z.string().min(1),
  response: agentResponse,
  latencyMs: z.int().nonnegative(),
  tokenUsage: z.strictObject({ input: z.int().nonnegative(), output: z.int().nonnegative() }).nullable(),
  tools: z.array(z.strictObject({
    name: z.string().min(1),
    outcome: z.enum(["ok", "not_found", "stale", "conflict", "unavailable", "forbidden"]),
    latencyMs: z.int().nonnegative(),
  })),
  guardrails: z.array(z.strictObject({ name: z.string().min(1), passed: z.boolean() })),
});

export const reviewDetail = z.strictObject({
  item: reviewItem,
  conversation: conversationResponse,
  trace: traceResponse,
  approval: z.strictObject({ id: opaqueId, draft: z.string(), allowedEdit: z.string() }).nullable(),
  canReply: z.boolean(),
});

export type ExecutionTrace = z.infer<typeof traceResponse>;
