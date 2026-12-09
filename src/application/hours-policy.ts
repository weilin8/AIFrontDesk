import { readToolData, readToolInput, toolResult } from "../contracts/tools.ts";
import type { SourceRef } from "../contracts/sources.ts";
import type { DemoSession } from "../domain/demo-session.ts";

export interface HoursPolicy {
  body: string;
  source: SourceRef;
}

export interface HoursPolicyReader {
  read(session: DemoSession, onDate: string): Promise<HoursPolicy | null>;
}

export function regularHours(body: string) {
  const [opens, closes] = body.split("–");
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (!opens || !closes || body !== `${opens}–${closes}`) return null;
  if (!time.test(opens) || !time.test(closes) || opens >= closes) return null;
  return { opens, closes };
}

const hoursResult = toolResult(readToolData.policySearch);

export async function searchHours(reader: HoursPolicyReader, session: DemoSession, onDate: string, observedAt: string) {
  const input = readToolInput.policySearch.parse({ topic: "hours", onDate });
  const policy = await reader.read(session, input.onDate);
  if (!policy) return hoursResult.parse({ status: "not_found", sources: [], observedAt });
  return hoursResult.parse({ status: "ok", data: [{ body: policy.body }], sources: [policy.source], observedAt });
}
