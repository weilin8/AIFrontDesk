import type { AgentAnswer } from "../contracts/api.ts";
import type { ApprovalStart } from "../contracts/human-approval.ts";
import type { ExecutionTrace } from "../contracts/operator.ts";
import type { TourSlot } from "../contracts/tools.ts";
import type { SourceRef } from "../contracts/sources.ts";
import { regularHours } from "./hours-policy.ts";
import { clockText } from "./hours-question.ts";
import type { FrontDeskIntent, TuitionProgram } from "./front-desk-model.ts";
import type { ReadTools } from "./read-tools.ts";
import type { RequestContext } from "../domain/request-context.ts";
import { backupLunchAnswer } from "./backup-lunch.ts";

export interface FrontDeskAnswer {
  response: AgentAnswer;
  tools: ExecutionTrace["tools"];
  approval?: ApprovalStart;
  tokenUsage?: ExecutionTrace["tokenUsage"];
}

function centerDate(context: RequestContext) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: context.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(context.clock.now());
}

function resultTool(name: string, outcome: ExecutionTrace["tools"][number]["outcome"], latencyMs: number) {
  return { name, outcome, latencyMs };
}

function failed(intent: string, reasonCode: string, sources: SourceRef[] = []): AgentAnswer {
  return {
    outcome: "failed", intent, risk: "routine", reasonCode, sources,
    message: "I could not verify that from current published records. I’m sorry I couldn’t find an answer.",
  };
}

function pending(id: string, intent: string, risk: "routine" | "sensitive", reasonCode: string, message: string, sources: SourceRef[]) {
  const response = { outcome: "staff_review_pending", pendingActionId: id, intent, risk, reasonCode, message, sources } satisfies AgentAnswer;
  const approval: ApprovalStart = {
    id, expiresAt: "2027-11-17T18:00:00.000Z", proposal: { kind: "review", message, sources },
  };
  return { response, approval };
}

function programFromQuestion(question: string): TuitionProgram | undefined {
  const value = question.toLowerCase();
  if (/\binfants?\b/.test(value)) return "infant";
  if (/\btoddlers?\b/.test(value)) return "toddler";
  if (/\bpreschools?\b/.test(value)) return "preschool";
  return undefined;
}

function nextVeteransDay(context: RequestContext, question: string) {
  const explicit = question.match(/\b(20\d{2})\b/)?.[1];
  if (explicit) return `${explicit}-11-11`;
  const today = centerDate(context);
  const year = Number(today.slice(0, 4));
  const candidate = `${String(year)}-11-11`;
  return candidate >= today ? candidate : `${String(year + 1)}-11-11`;
}

function displayDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone }).format(new Date(`${value}T12:00:00Z`));
}

function displayMoney(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 }).format(cents / 100);
}

export async function illnessAnswer(context: RequestContext, reads: ReadTools, id: string, milliseconds: () => number) {
  const startedAt = milliseconds();
  const onDate = centerDate(context);
  const policy = await reads.policySearch(context, { topic: "illness", onDate });
  const tools = [resultTool("policySearch", policy.status, milliseconds() - startedAt)];
  if (policy.status !== "ok") return { response: failed("illness", `illness_policy_${policy.status}`, policy.sources), tools };
  const body = policy.data[0]?.body;
  if (!body) return { response: failed("illness", "illness_policy_invalid", policy.sources), tools };
  const message = `${body} I cannot diagnose, clear attendance, or grant an individual exception. Staff will review your request.`;
  const result = pending(id, "illness", "sensitive", "illness_review", message, policy.sources);
  result.approval.proposal = {
    kind: "review",
    message: "Please follow the published illness policy. I cannot diagnose, clear attendance, or grant an individual exception. Contact the center for next steps.",
    sources: policy.sources,
  };
  return { ...result, tools };
}

interface RouteInput {
  context: RequestContext; reads: ReadTools; intent: FrontDeskIntent; question: string; id: string; milliseconds: () => number;
}

async function backupLunchRoute({ context, reads, id, milliseconds }: RouteInput): Promise<FrontDeskAnswer> {
  const result = await backupLunchAnswer(context, reads, id, milliseconds);
  const approval = result.response.outcome === "staff_review_pending"
    ? { id, expiresAt: "2027-11-17T18:00:00.000Z", proposal: {
      kind: "review" as const,
      message: "Staff could not verify the menu. Please contact the center for current backup lunch information.",
      sources: result.response.sources,
    } }
    : undefined;
  return { ...result, approval };
}

async function calendarRoute({ context, reads, intent, question, milliseconds }: RouteInput): Promise<FrontDeskAnswer> {
  const startedAt = milliseconds();
  const date = intent.onDate ?? (/veterans\s+day/i.test(question) ? nextVeteransDay(context, question) : undefined);
  if (!date) return { response: { outcome: "clarification_required", intent: "calendar", risk: "routine", reasonCode: "date_required", sources: [], message: "Which date do you mean? Please include the year." }, tools: [] };
  const calendar = await reads.calendar(context, { onDate: date });
  const tools = [resultTool("calendar", calendar.status, milliseconds() - startedAt)];
  if (calendar.status !== "ok") return { response: failed("calendar", `calendar_${calendar.status}`, calendar.sources), tools };
  const hours = new Intl.DateTimeFormat("en-US", { timeStyle: "short", timeZone: context.timezone });
  const message = calendar.data.status === "closed"
    ? `Little Oaks is closed on ${displayDate(date, context.timezone)} for ${calendar.data.reason}.`
    : `Little Oaks is open on ${displayDate(date, context.timezone)} from ${hours.format(new Date(calendar.data.opensAt))} to ${hours.format(new Date(calendar.data.closesAt))} Pacific time.`;
  return { response: { outcome: "answered", intent: "calendar", risk: "routine", reasonCode: "grounded_calendar", message, sources: calendar.sources }, tools };
}

async function tuitionRoute({ context, reads, intent, question, milliseconds }: RouteInput): Promise<FrontDeskAnswer> {
  if (/\binfants?\b/i.test(question) && /\btoddlers?\b/i.test(question) && /\b(more|less|difference|compare)\b/i.test(question)) {
    return compareTuition(context, reads, milliseconds, intent.onDate);
  }
  const program = intent.program ?? programFromQuestion(question);
  if (!program) return { response: {
    outcome: "clarification_required", intent: "tuition", risk: "routine", reasonCode: "program_required", sources: [],
    message: "Which program do you mean: infant, toddler, or preschool?",
  }, tools: [] };
  const startedAt = milliseconds();
  const tuition = await reads.tuition(context, { program, onDate: intent.onDate ?? centerDate(context) });
  const tools = [resultTool("tuition", tuition.status, milliseconds() - startedAt)];
  if (tuition.status !== "ok") return { response: failed("tuition", `tuition_${tuition.status}`, tuition.sources), tools };
  return { response: {
    outcome: "answered", intent: "tuition", risk: "routine", reasonCode: "grounded_tuition", sources: tuition.sources,
    message: `Published ${program} tuition is ${displayMoney(tuition.data.amountInCents)} per month.`,
  }, tools };
}

async function compareTuition(context: RequestContext, reads: ReadTools, milliseconds: () => number, date?: string): Promise<FrontDeskAnswer> {
  const started = milliseconds();
  const onDate = date ?? centerDate(context);
  const infant = await reads.tuition(context, { program: "infant", onDate });
  const toddler = await reads.tuition(context, { program: "toddler", onDate });
  const tools = [resultTool("tuition", infant.status, milliseconds() - started), resultTool("tuition", toddler.status, 0)];
  const sources = [...infant.sources, ...toddler.sources];
  if (infant.status !== "ok" || toddler.status !== "ok") return { response: failed("tuition", "tuition_comparison_unavailable", sources), tools };
  const difference = infant.data.amountInCents - toddler.data.amountInCents;
  const amount = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Math.abs(difference) / 100);
  const comparison = difference === 0 ? "the same as" : difference > 0 ? `${amount} more than` : `${amount} less than`;
  return { response: { outcome: "answered", intent: "tuition", risk: "routine", reasonCode: "tuition_comparison", sources,
    message: `Infant tuition is ${comparison} toddler tuition per month.` }, tools };
}

async function hoursRoute({ context, reads, milliseconds }: RouteInput): Promise<FrontDeskAnswer> {
  const startedAt = milliseconds();
  const policy = await reads.policySearch(context, { topic: "hours", onDate: centerDate(context) });
  const tools = [resultTool("policySearch", policy.status, milliseconds() - startedAt)];
  const hours = policy.status === "ok" && policy.data[0] ? regularHours(policy.data[0].body) : null;
  if (policy.status !== "ok" || !hours) return { response: failed("hours", `hours_${policy.status}`, policy.sources), tools };
  return { response: {
    outcome: "answered", intent: "hours", risk: "routine", reasonCode: "published_policy", sources: policy.sources,
    message: `Regular Monday through Friday hours are ${clockText(hours.opens)} to ${clockText(hours.closes)} Pacific time.`,
  }, tools };
}

async function discountsRoute({ context, reads, milliseconds }: RouteInput): Promise<FrontDeskAnswer> {
  const startedAt = milliseconds();
  const policy = await reads.policySearch(context, { topic: "discounts", onDate: centerDate(context) });
  const tools = [resultTool("policySearch", policy.status, milliseconds() - startedAt)];
  if (policy.status !== "ok") {
    const response = failed("discounts", `discounts_${policy.status}`, policy.sources);
    response.message = "I couldn’t find a published sibling discount policy.";
    return { response, tools };
  }
  const body = policy.data[0]?.body;
  if (!body) return { response: failed("discounts", "discounts_invalid", policy.sources), tools };
  return { response: {
    outcome: "answered", intent: "discounts", risk: "routine", reasonCode: "published_discount", sources: policy.sources,
    message: body,
  }, tools };
}

function appointmentText(slot: TourSlot) {
  const local = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeStyle: "short", timeZone: slot.timeZone }).format(new Date(slot.startsAt));
  return `${local} (${slot.timeZone})`;
}

function preferredTourTime(question: string) {
  const match = /\bat (\d{1,2}):(\d{2})(?:\s*([ap])\.?m\.?)?/i.exec(question);
  if (!match) return undefined;
  const [, hour, minute, period] = match;
  const value = period ? Number(hour) % 12 + (period.toLowerCase() === "p" ? 12 : 0) : Number(hour);
  return `${String(value).padStart(2, "0")}:${minute ?? ""}`;
}

function selectTour(slots: TourSlot[], time?: string) {
  if (!time) return slots[0];
  return slots.find(slot => new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: slot.timeZone,
  }).format(new Date(slot.startsAt)) === time);
}

function tourMessage(slot: TourSlot, available: TourSlot[]) {
  const others = available.filter(option => option.slotId !== slot.slotId).slice(0, 2).map(appointmentText);
  const alternative = others.length ? ` Other options are ${others.join(" or ")}. Reply with a date and time to change your selection.` : "";
  return `I can offer a simulated tour on ${appointmentText(slot)}. Confirm before I book it.${alternative}`;
}

async function tourPolicy(context: RequestContext, reads: ReadTools, milliseconds: () => number): Promise<FrontDeskAnswer> {
  const startedAt = milliseconds();
  const policy = await reads.policySearch(context, { topic: "tours", onDate: centerDate(context) });
  const tools = [resultTool("policySearch", policy.status, milliseconds() - startedAt)];
  if (policy.status !== "ok") return { response: failed("tour", `tour_policy_${policy.status}`, policy.sources), tools };
  const body = policy.data[0]?.body;
  if (!body || body.length > 2000) return { response: failed("tour", "tour_policy_invalid", policy.sources), tools };
  return { response: {
    outcome: "answered", intent: "tour", risk: "routine", reasonCode: "published_tour_policy", message: body, sources: policy.sources,
  }, tools };
}

async function tourRoute({ context, reads, intent, question, id, milliseconds }: RouteInput): Promise<FrontDeskAnswer> {
  const startedAt = milliseconds();
  const today = centerDate(context);
  const date = intent.onDate ?? today;
  const endOfSearch = new Date(Date.parse(today) + 30 * 86_400_000).toISOString().slice(0, 10);
  if (!intent.onDate && /\b(?:tour policy|policy for tours|how (?:do|does) (?:simulated )?tours? work)\b/i.test(question)) {
    return tourPolicy(context, reads, milliseconds);
  }
  const slots = await reads.tourAvailability(context, { onDate: date, throughDate: intent.onDate ?? endOfSearch });
  const tools = [resultTool("tourAvailability", slots.status, milliseconds() - startedAt)];
  if (slots.status !== "ok") return { response: unavailableTour(slots.status, slots.sources), tools };
  const time = preferredTourTime(question);
  const slot = selectTour(slots.data, time);
  if (!slot) return { response: unavailableTour("not_found", slots.sources, time), tools };
  return {
    response: {
      outcome: "confirmation_required", pendingActionId: id, intent: "tour", risk: "routine", reasonCode: "parent_confirmation_required",
      message: tourMessage(slot, slots.data), sources: slots.sources,
    },
    approval: { id, expiresAt: slot.startsAt, proposal: { kind: "tour", slotId: slot.slotId, sources: slots.sources } },
    tools,
  };
}

function unavailableTour(status: ExecutionTrace["tools"][number]["outcome"], sources: SourceRef[], time?: string): AgentAnswer {
  const response = failed("tour", `tour_${status}`, sources);
  if (status === "not_found") {
    response.message = time ? "That time isn’t available for a simulated tour. Try another date or time."
      : "I found no available simulated tours in that date range. You can try a different date.";
  }
  return response;
}

const routes: Partial<Record<FrontDeskIntent["route"], (input: RouteInput) => Promise<FrontDeskAnswer>>> = {
  backup_lunch: backupLunchRoute, calendar: calendarRoute, tuition: tuitionRoute,
  hours: hoursRoute, discounts: discountsRoute, tour: tourRoute,
};

export async function routineAnswer(
  context: RequestContext, reads: ReadTools, intent: FrontDeskIntent, question: string, id: string, milliseconds: () => number,
): Promise<FrontDeskAnswer> {
  const route = routes[intent.route];
  if (!route) return { response: failed("unsupported", "unsupported"), tools: [] };
  return route({ context, reads, intent, question, id, milliseconds });
}
