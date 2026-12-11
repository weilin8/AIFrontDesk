import { z } from "zod";
import { opaqueId, text } from "./sources.ts";

export const staffFollowUp = z.enum(["lunch", "rest"]);
export type StaffFollowUp = z.infer<typeof staffFollowUp>;

export const handoffStatus = z.enum(["offered", "unavailable", "pending", "replied", "closed", "expired"]);
export type HandoffStatus = z.infer<typeof handoffStatus>;
export const handoffRequest = z.strictObject({ exchangeId: opaqueId });

export const staffReplies = {
  follow_up: "Thanks for reaching out to Little Oaks. Please contact the center office so we can help with your question.",
  policy_gap: "We don’t have a published answer to your question yet. Please contact the center office for the latest information.",
  admissions: "Please contact the Little Oaks office to discuss admissions and arrange a tour.",
  lunch_confirmed: "I checked with the classroom and we’ve set aside a backup lunch. You don’t need to bring the lunchbox back.",
  blanket_dropoff_confirmed: "I checked with the classroom. You can leave the small labeled blanket in a bag at the front desk before rest. I’ve let the teacher know to collect it before rest.",
} as const;

export const staffReply = z.union([
  z.strictObject({ reply: z.enum(["follow_up", "policy_gap", "admissions", "lunch_confirmed", "blanket_dropoff_confirmed"]) }),
  z.strictObject({ message: text }),
]);
export type StaffReply = z.infer<typeof staffReply>;
export type StaffReplyChoice = keyof typeof staffReplies;

export const followUpReply = { lunch: "lunch_confirmed", rest: "blanket_dropoff_confirmed" } as const satisfies Record<StaffFollowUp, StaffReplyChoice>;

export function staffReplyAllowed(reply: StaffReplyChoice, followUp?: StaffFollowUp) {
  if (reply === followUpReply.lunch) return followUp === "lunch";
  if (reply === followUpReply.rest) return followUp === "rest";
  return true;
}
export const deskPhone = "+12025550100";
