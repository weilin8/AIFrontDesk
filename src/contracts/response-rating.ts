import { z } from "zod";
import { instant, opaqueId } from "./sources.ts";

const note = z.string().trim().min(1).max(500);
const good = z.strictObject({ rating: z.literal("good") });
const needsImprovement = z.strictObject({ rating: z.literal("needs_improvement"), note });

export const ratingInput = z.discriminatedUnion("rating", [
  good.extend({ exchangeId: opaqueId }),
  needsImprovement.extend({ exchangeId: opaqueId }),
]);

const attribution = { staffId: opaqueId, ratedAt: instant };
export const negativeRating = needsImprovement.extend(attribution);
export const responseRating = z.discriminatedUnion("rating", [good.extend(attribution), negativeRating]);

export type RatingInput = z.infer<typeof ratingInput>;
export type ResponseRating = z.infer<typeof responseRating>;
