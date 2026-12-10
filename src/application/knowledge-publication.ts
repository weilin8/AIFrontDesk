import type { KnowledgePublication } from "../contracts/knowledge.ts";
import { regularHours } from "./hours-policy.ts";

export function knowledgeDay(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export const backupLunchContent = /^Backup lunch is available on open days(?: for \$\d{1,4}\.\d{2} per meal)?\.$/;

export function policyContentAllowed(topic: string, content: string) {
  switch (topic) {
    case "hours": return Boolean(regularHours(content));
    case "backup_lunch": return backupLunchContent.test(content);
    case "illness": return /^The Little Oaks demo handbook requires a fever-free period of [1-9]\d{0,2} hours\.$/.test(content);
    case "discounts":
    case "tours": return content.length <= 2000;
    default: return true;
  }
}

export function nextKnowledgeDay(date: string) {
  return new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10);
}

export function operationalVersion(change: Exclude<KnowledgePublication, { kind: "policy" }>, key: string, id: string, timeZone: string) {
  if (change.kind === "tuition") {
    return { data: { ...change.data, currency: "USD", interval: "month" }, freshUntil: null };
  }
  if (change.effectiveFrom !== key || change.effectiveUntil !== nextKnowledgeDay(key)) return null;
  if (change.kind === "tour_slot") {
    const { startsAt } = change.data;
    if (knowledgeDay(new Date(startsAt), timeZone) !== key) return null;
    return { data: { slotId: id, startsAt, timeZone }, freshUntil: startsAt };
  }
  if (change.kind === "calendar" && change.data.status === "open") {
    const { opensAt, closesAt } = change.data;
    const day = (value: string) => knowledgeDay(new Date(value), timeZone);
    if (day(opensAt) !== key || day(closesAt) !== key) return null;
  }
  return { data: change.data, freshUntil: null };
}
