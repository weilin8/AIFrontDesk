import { z } from "zod";
import { policyPublish } from "./api.ts";
import { dateOnly, instant, opaqueId, sourceRef } from "./sources.ts";
import { bookingReceipt, readToolData } from "./tools.ts";

export const knowledgeId = z.union([opaqueId, z.literal("discounts")]);
const kind = z.enum(["policy", "calendar", "tuition", "menu", "tour_slot"]);
const audience = z.enum(["all", "parent", "staff"]);
const title = z.string().trim().min(1).max(160);

const summary = z.strictObject({
  id: knowledgeId,
  kind,
  topic: z.string(),
  title,
  latestVersion: z.int().nonnegative(),
});
export const knowledgeCatalog = z.array(summary);

const version = z.strictObject({
  source: sourceRef,
  publishedAt: instant.nullable(),
  publishedBy: opaqueId.nullable(),
});
const policyData = z.strictObject({ content: z.string(), audience });
export const knowledgeVersion = z.discriminatedUnion("kind", [
  version.extend({ kind: z.literal("policy"), data: policyData }),
  version.extend({ kind: z.literal("calendar"), data: readToolData.calendar }),
  version.extend({ kind: z.literal("tuition"), data: readToolData.tuition }),
  version.extend({ kind: z.literal("menu"), data: readToolData.meals }),
  version.extend({ kind: z.literal("tour_slot"), data: bookingReceipt.omit({ bookingId: true }) }),
]);
export const knowledgeDetail = summary.extend({
  asOf: dateOnly,
  effectiveVersion: z.int().positive().nullable(),
  booked: z.boolean(),
  versions: z.array(knowledgeVersion),
});

const publication = z.strictObject({
  expectedVersion: z.int().nonnegative(),
  confirmed: z.literal(true),
  title,
  effectiveFrom: dateOnly,
  effectiveUntil: dateOnly.nullable(),
});

const opening = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("closed"), reason: z.string().trim().min(1).max(160) }),
  z.strictObject({ status: z.literal("open"), opensAt: instant, closesAt: instant })
    .refine(value => Date.parse(value.opensAt) < Date.parse(value.closesAt)),
]);

export const knowledgePublish = z.discriminatedUnion("kind", [
  publication.extend({ kind: z.literal("policy"), content: policyPublish.shape.content, audience }),
  publication.extend({ kind: z.literal("calendar"), data: opening }),
  publication.extend({ kind: z.literal("tuition"), data: z.strictObject({ amountInCents: z.int().nonnegative().max(100_000_000) }) }),
  publication.extend({ kind: z.literal("menu"), data: z.strictObject({
    items: z.array(z.string().trim().min(1).max(80)).min(1).max(15),
  }) }),
  publication.extend({ kind: z.literal("tour_slot"), data: z.strictObject({ startsAt: instant }) }),
]).refine(change => change.effectiveUntil === null || change.effectiveFrom < change.effectiveUntil);

export type KnowledgeSummary = z.infer<typeof summary>;
export type KnowledgeDetail = z.infer<typeof knowledgeDetail>;
export type KnowledgeVersion = z.infer<typeof knowledgeVersion>;
export type KnowledgePublication = z.infer<typeof knowledgePublish>;
