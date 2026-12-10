import type { AgentAnswer } from "../contracts/api.ts";
import type { ExecutionTrace } from "../contracts/operator.ts";
import type { HoursPolicy } from "./hours-policy.ts";
import { regularHours } from "./hours-policy.ts";

export interface HoursIntent {
  route: "policy_search" | "unsupported";
  modelVersion: string;
  tokenUsage: ExecutionTrace["tokenUsage"];
}

export interface HoursModel {
  version: string;
  classify(question: string): Promise<HoursIntent>;
}

export const promptVersion = "hours-intent-v1";
export const graphVersion = "weekday-hours-v1";
export const unsupportedQuestion = "Question outside the weekday hours demo";

export function clockText(time: string) {
  const hour = Number(time.slice(0, 2));
  return `${String(hour % 12 || 12)}:${time.slice(3)} ${hour < 12 ? "a.m." : "p.m."}`;
}

export function hoursAnswer(policy: HoursPolicy | null, reason: "unsupported" | "provider_unavailable" | "missing_policy"): AgentAnswer {
  const hours = policy ? regularHours(policy.body) : null;
  if (policy && hours) {
    return {
      outcome: "answered", intent: "hours", risk: "routine", reasonCode: "published_policy",
      message: `Regular Monday through Friday hours are ${clockText(hours.opens)} to ${clockText(hours.closes)} Pacific time.`,
      sources: [policy.source],
    };
  }
  return {
    outcome: "failed", intent: "hours", risk: "routine", reasonCode: reason, sources: [],
    message: "I can answer questions about regular weekday hours when a published policy is available. For other questions, contact the center. In an emergency, call your local emergency number.",
  };
}
