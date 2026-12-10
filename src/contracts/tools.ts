import { z } from "zod";
import { dateOnly, instant, opaqueId, sourceRef } from "./sources.ts";

export const readToolInput = {
  handbook: z.strictObject({ onDate: dateOnly }),
  policySearch: z.strictObject({
    topic: z.enum(["hours", "closures", "tuition", "backup_lunch", "illness", "allergies", "pickup", "tours", "discounts"]),
    onDate: dateOnly,
  }),
  calendar: z.strictObject({ onDate: dateOnly }),
  tuition: z.strictObject({ program: z.enum(["infant", "toddler", "preschool"]), onDate: dateOnly }),
  meals: z.strictObject({ onDate: dateOnly }),
  tourAvailability: z.strictObject({ onDate: dateOnly, throughDate: dateOnly.optional() }).refine(({ onDate, throughDate }) => {
    if (!throughDate) return true;
    const days = (Date.parse(throughDate) - Date.parse(onDate)) / 86_400_000;
    return days >= 0 && days <= 30;
  }),
};

const tourSlot = z.strictObject({
  slotId: opaqueId,
  startsAt: instant,
  timeZone: z.string().min(1),
});
export const readToolData = {
  handbook: z.array(z.strictObject({ body: z.string().min(1) })).min(1).max(7),
  policySearch: z.array(z.strictObject({ body: z.string().min(1) })).min(1),
  calendar: z.discriminatedUnion("status", [
    z.strictObject({ status: z.literal("closed"), reason: z.string().min(1) }),
    z.strictObject({ status: z.literal("open"), opensAt: instant, closesAt: instant }),
  ]),
  tuition: z.strictObject({ amountInCents: z.int().nonnegative(), currency: z.literal("USD"), interval: z.literal("month") }),
  meals: z.strictObject({ items: z.array(z.string().min(1)).min(1) }),
  tourAvailability: z.array(tourSlot),
};

export function toolResult<T extends z.ZodType>(data: T) {
  return z.discriminatedUnion("status", [
    z.strictObject({ status: z.literal("ok"), data, sources: z.array(sourceRef).min(1), observedAt: instant }),
    z.strictObject({ status: z.enum(["not_found", "stale", "conflict", "unavailable", "forbidden"]), sources: z.array(sourceRef), observedAt: instant }),
  ]);
}

export const bookingReceipt = tourSlot.extend({ bookingId: opaqueId });

export type TourSlot = z.infer<typeof tourSlot>;
