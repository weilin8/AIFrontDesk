import { z } from "zod";

export const opaqueId = z.uuid();
export const dateOnly = z.iso.date();
export const instant = z.iso.datetime();
export const text = z.string().trim().min(1).max(2000);

export const sourceRef = z.strictObject({
  type: z.enum(["policy", "calendar", "tuition", "menu", "tour_slot"]),
  recordId: opaqueId,
  version: z.int().positive(),
  title: z.string().trim().min(1).max(160),
  effectiveFrom: dateOnly,
  effectiveUntil: dateOnly.nullable(),
}).refine(source => source.effectiveUntil === null || source.effectiveFrom < source.effectiveUntil);

export type SourceRef = z.infer<typeof sourceRef>;
