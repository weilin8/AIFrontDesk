import { z } from "zod";
import { opaqueId } from "./sources.ts";

export const handoffStatus = z.enum(["offered", "unavailable", "pending", "replied", "closed", "expired"]);
export type HandoffStatus = z.infer<typeof handoffStatus>;
export const handoffRequest = z.strictObject({ exchangeId: opaqueId });

export const staffReplies = {
  follow_up: "Thanks for reaching out to Little Oaks. Please contact the center office so we can help with your question.",
  policy_gap: "We don’t have a published answer to your question yet. Please contact the center office for the latest information.",
  admissions: "Please contact the Little Oaks office to discuss admissions and arrange a tour.",
} as const;

export const staffReply = z.strictObject({ reply: z.enum(["follow_up", "policy_gap", "admissions"]) });
export const deskPhone = "+12025550100";
