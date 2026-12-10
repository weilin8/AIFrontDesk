import { z } from "zod";
import { agentOutcome, conversationResponse } from "./api.ts";
import { reviewItem, traceResponse } from "./operator.ts";
import { responseRating } from "./response-rating.ts";
import { instant, opaqueId, text } from "./sources.ts";

export const conversationLogQuery = z.strictObject({
  cursor: opaqueId.optional(),
  outcome: agentOutcome.optional(),
});

export const conversationLogPage = z.strictObject({
  items: z.array(z.strictObject({
    id: opaqueId,
    firstQuestion: text.nullable(),
    lastTurnAt: instant.nullable(),
    latestOutcome: agentOutcome.nullable(),
  })),
  nextCursor: opaqueId.nullable(),
});

export const conversationLogDetail = z.strictObject({
  conversation: conversationResponse,
  exchanges: z.array(z.strictObject({
    trace: traceResponse,
    createdAt: instant,
    rating: responseRating.nullable(),
    review: reviewItem.nullable(),
    replays: z.array(z.strictObject({ trace: traceResponse, createdAt: instant })),
  })),
});

export type ConversationLogQuery = z.infer<typeof conversationLogQuery>;
export type ConversationLogPage = z.infer<typeof conversationLogPage>;
export type ConversationLogDetail = z.infer<typeof conversationLogDetail>;

export const responseFeedQuery = conversationLogQuery.extend({
  unrated: z.literal("true").optional(),
});

export const responseFeedPage = z.strictObject({
  items: z.array(z.strictObject({
    id: opaqueId,
    conversationId: opaqueId,
    question: text,
    answer: text,
    outcome: agentOutcome,
    createdAt: instant,
    rating: z.enum(["good", "needs_improvement"]).nullable(),
  })),
  nextCursor: opaqueId.nullable(),
});

export type ResponseFeedQuery = z.infer<typeof responseFeedQuery>;
export type ResponseFeedPage = z.infer<typeof responseFeedPage>;
