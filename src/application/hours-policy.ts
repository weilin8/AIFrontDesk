import type { SourceRef } from "../contracts/sources.ts";

export interface HoursPolicy {
  body: string;
  source: SourceRef;
}

export function regularHours(body: string) {
  const [opens, closes] = body.split("–");
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (!opens || !closes || body !== `${opens}–${closes}`) return null;
  if (!time.test(opens) || !time.test(closes) || opens >= closes) return null;
  return { opens, closes };
}

export function clockText(time: string) {
  const hour = Number(time.slice(0, 2));
  return `${String(hour % 12 || 12)}:${time.slice(3)} ${hour < 12 ? "a.m." : "p.m."}`;
}
