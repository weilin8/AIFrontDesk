import type { AgentAnswer } from "../contracts/api.ts";
import type { HandoffStatus, StaffFollowUp } from "../contracts/handoff.ts";

export function explicitlyRequestsStaff(question: string) {
  return /^(?:(?:please|can i|could i|may i|i(?:'d| would) like to|i (?:want|need) to)\s+)?(?:talk (?:to|with)|speak (?:to|with)|hear from|contact|ask|reach|message)\s+(?:a |the |someone on )?(?:human|person|staff(?: member)?|teacher|front desk|someone)(?:\s+please)?[?.!]*$/i.test(question)
    || /^(?:can (?:a |the )?(?:staff(?: member)?|teacher|human|person) (?:help|reply|contact me)|(?:i )?need (?:a |the )?(?:human|staff)(?: help)?)[?.!]*$/i.test(question)
    || /^(?:(?:can|could|would) you )?(?:please )?(?:get|(?:connect|put) me (?:through to|in touch with|with)) (?:a |the )?(?:human|person|staff(?: member)?|teacher|someone)(?: for me)?(?:,? please)?[?.!]*$/i.test(question);
}

const misplacedLunch = /\b(?:forgot(?:ten)?|left)\b[^.!?]{0,55}\blunch(?:box)?\b|\bfound\b[^.!?]{0,55}\blunchbox\b|\blunch(?:box)? (?:is )?(?:missing|still in|at home|in the car)\b/i;
const lunchDecision = /\b(?:come back|bring (?:it|lunch|food) (?:back|in)|set aside|reserve|has a lunch|will (?:he|she|they) (?:eat|have))\b/i;
const blanketLogistics = /\b(?:drop(?:ping)?[ -](?:it[ -])?off|bring|leave)\b/i;
const blanketTiming = /\b(?:forgot(?:ten)?|today|lunch break|noon|before (?:the )?(?:rest|nap)|at home|by the (?:front )?door)\b/i;

export function requestedStaffFollowUp(question: string): StaffFollowUp | undefined {
  if (/\bblanket\b/i.test(question) && blanketLogistics.test(question) && blanketTiming.test(question)) return "rest";
  if (misplacedLunch.test(question) || (/\b(?:lunch(?:box)?|meal)\b/i.test(question) && lunchDecision.test(question))) return "lunch";
  return undefined;
}

export function withStaffFollowUp(answer: AgentAnswer, question: string): AgentAnswer {
  if (answer.risk !== "routine" || answer.reasonCode === "center_closed") return answer;
  if (answer.outcome !== "answered" && answer.outcome !== "failed") return answer;
  if (!["backup_lunch", "handbook", "unsupported", "unknown"].includes(answer.intent)) return answer;
  const staffFollowUp = requestedStaffFollowUp(question);
  return staffFollowUp ? { ...answer, staffFollowUp } : answer;
}

export function canAskStaff(answer: AgentAnswer) {
  if (answer.risk !== "routine" || answer.intent === "illness") return false;
  return answer.outcome === "failed" || (answer.outcome === "answered" && Boolean(answer.staffFollowUp));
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
