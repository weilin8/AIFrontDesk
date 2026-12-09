import type { AgentAnswer } from "../contracts/api.ts";
import type { ExecutionTrace } from "../contracts/operator.ts";
import type { SourceRef } from "../contracts/sources.ts";
import type { RequestContext } from "../domain/request-context.ts";
import type { ReadTools } from "./read-tools.ts";

type ReadOutcome = ExecutionTrace["tools"][number]["outcome"];

function centerDate(context: RequestContext) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: context.timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(context.clock.now());
}

function pending(id: string, reason: string, sources: SourceRef[]): AgentAnswer {
  return {
    outcome: "staff_review_pending", pendingActionId: id, intent: "backup_lunch", risk: "routine",
    reasonCode: reason, sources,
    message: "I could not verify every part of today’s backup lunch from current published records. I’ve sent it to staff for review.",
  };
}

export async function backupLunchAnswer(
  context: RequestContext, reads: ReadTools, pendingActionId: string, milliseconds: () => number,
) {
  const onDate = centerDate(context);
  const tools: ExecutionTrace["tools"] = [];
  let startedAt = milliseconds();
  const record = (name: string, outcome: ReadOutcome) => {
    tools.push({ name, outcome, latencyMs: milliseconds() - startedAt });
    startedAt = milliseconds();
  };
  const policy = await reads.policySearch(context, { topic: "backup_lunch", onDate });
  record("policySearch", policy.status);
  if (policy.status !== "ok") return { response: pending(pendingActionId, `policy_${policy.status}`, policy.sources), tools };
  const policyBody = policy.data[0]?.body;
  if (policy.data.length !== 1 || policyBody !== "Backup lunch is available on open days.") {
    return { response: pending(pendingActionId, "policy_unrecognized", policy.sources), tools };
  }
  const calendar = await reads.calendar(context, { onDate });
  record("calendar", calendar.status);
  const firstSources = [...policy.sources, ...calendar.sources];
  if (calendar.status !== "ok") return { response: pending(pendingActionId, `calendar_${calendar.status}`, firstSources), tools };
  if (calendar.data.status === "closed") {
    return { response: {
      outcome: "answered", intent: "backup_lunch", risk: "routine", reasonCode: "center_closed",
      message: `Little Oaks is closed today for ${calendar.data.reason}, so there is no backup lunch menu to report.`,
      sources: firstSources,
    } satisfies AgentAnswer, tools };
  }
  const menu = await reads.meals(context, { onDate });
  record("meals", menu.status);
  const sources = [...firstSources, ...menu.sources];
  if (menu.status !== "ok") return { response: pending(pendingActionId, `menu_${menu.status}`, sources), tools };
  return { response: {
    outcome: "answered", intent: "backup_lunch", risk: "routine", reasonCode: "grounded_backup_lunch",
    message: `The published policy says backup lunch is available on open days. Little Oaks is open today, and the published menu is ${menu.data.items.join(" and ")}.`,
    sources,
  } satisfies AgentAnswer, tools };
}
