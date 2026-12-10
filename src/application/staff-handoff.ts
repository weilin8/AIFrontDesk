import type { AgentAnswer } from "../contracts/api.ts";
import type { HandoffStatus } from "../contracts/handoff.ts";

export function explicitlyRequestsStaff(question: string) {
  return /^(?:(?:please|can i|could i|may i|i(?:'d| would) like to|i (?:want|need) to)\s+)?(?:talk (?:to|with)|speak (?:to|with)|hear from|contact|ask|reach|message)\s+(?:a |the |someone on )?(?:human|person|staff(?: member)?|teacher|front desk|someone)(?:\s+please)?[?.!]*$/i.test(question)
    || /^(?:can (?:a |the )?(?:staff(?: member)?|teacher|human|person) (?:help|reply|contact me)|(?:i )?need (?:a |the )?(?:human|staff)(?: help)?)[?.!]*$/i.test(question);
}

export function canAskStaff(answer: AgentAnswer) {
  return answer.outcome === "failed" && answer.risk === "routine" && answer.intent !== "illness";
}

export interface RecordedHandoff {
  expiresAt: Date;
  repliedAt: Date | null;
  closedAt: Date | null;
  replyMessage: string | null;
}

export function projectedHandoff(
  answer: AgentAnswer, record: RecordedHandoff | null, accepting: boolean, dismissed: boolean, now: Date,
): HandoffStatus | undefined {
  if (record?.repliedAt) return "replied";
  if (record?.closedAt) return "closed";
  if (record) return record.expiresAt <= now ? "expired" : "pending";
  if (dismissed || !canAskStaff(answer)) return undefined;
  return accepting ? "offered" : "unavailable";
}
