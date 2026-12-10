import { readToolData, readToolInput, toolResult } from "../contracts/tools.ts";
import type { RequestContext } from "../domain/request-context.ts";

type ToolName = keyof typeof readToolInput;

export interface ReadSelection {
  tool: ToolName;
  key: string;
  onDate: string;
  throughDate?: string;
  observedAt: string;
}

export interface EvidenceRecord {
  source: unknown;
  data: unknown;
  stale: boolean;
}

export type ReadEvidence = (context: RequestContext, selection: ReadSelection) => Promise<EvidenceRecord[] | null>;

function collect(tool: ToolName, records: EvidenceRecord[]) {
  const first = records[0];
  const sources = records.map(record => record.source);
  if (!first) return { status: "not_found", sources };
  const current = records.filter(record => !record.stale);
  const active = current[0];
  if (!active) return { status: "stale", sources };
  const activeSources = current.map(record => record.source);
  const data = current.map(record => record.data);
  if (tool === "handbook") return { status: "ok", sources: activeSources, data: data.map(body => ({ body })) };
  if (tool === "tourAvailability") return { status: "ok", sources: activeSources, data };
  if (tool === "policySearch") {
    if (new Set(data).size > 1) return { status: "conflict", sources: activeSources };
    return { status: "ok", sources: activeSources, data: data.map(body => ({ body })) };
  }
  if (current.length > 1) return { status: "conflict", sources: activeSources };
  return { status: "ok", sources: activeSources, data: active.data };
}

function bindReadTool<Input extends { onDate: string; throughDate?: string }, Result>(
  read: ReadEvidence,
  tool: ToolName,
  input: { parse(value: unknown): Input },
  result: { parse(value: unknown): Result },
  key: (args: Input) => string,
) {
  return async (context: RequestContext, value: unknown): Promise<Result> => {
    const args = input.parse(value);
    const observedAt = context.clock.now().toISOString();
    try {
      const records = await read(context, { tool, key: key(args), onDate: args.onDate, observedAt, throughDate: args.throughDate });
      const outcome = records ? collect(tool, records) : { status: "forbidden", sources: [] };
      return result.parse({ ...outcome, observedAt });
    } catch {
      return result.parse({ status: "unavailable", sources: [], observedAt });
    }
  };
}

export function createReadTools(read: ReadEvidence) {
  return {
    handbook: bindReadTool(read, "handbook", readToolInput.handbook, toolResult(readToolData.handbook), () => "handbook"),
    policySearch: bindReadTool(read, "policySearch", readToolInput.policySearch, toolResult(readToolData.policySearch), args => args.topic),
    calendar: bindReadTool(read, "calendar", readToolInput.calendar, toolResult(readToolData.calendar), args => args.onDate),
    tuition: bindReadTool(read, "tuition", readToolInput.tuition, toolResult(readToolData.tuition), args => args.program),
    meals: bindReadTool(read, "meals", readToolInput.meals, toolResult(readToolData.meals), args => args.onDate),
    tourAvailability: bindReadTool(read, "tourAvailability", readToolInput.tourAvailability, toolResult(readToolData.tourAvailability), args => args.onDate),
  };
}

export type ReadTools = ReturnType<typeof createReadTools>;
