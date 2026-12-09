import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { reply, type EvalCase } from "./contract.ts";
import { instructions } from "./prompt.ts";

export function openProvider(apiKey: string, model: string, baseURL?: string) {
  const client = new OpenAI({ apiKey, baseURL, timeout: 25_000, maxRetries: 0 });
  return async (sample: Pick<EvalCase, "turns" | "evidence">, fixture: { clock: string; timeZone: string }) => {
    const start = performance.now();
    const response = await client.responses.parse({
      model,
      instructions,
      input: JSON.stringify({ clock: fixture.clock, timeZone: fixture.timeZone, turns: sample.turns, evidence: sample.evidence }),
      store: false,
      max_output_tokens: 500,
      text: { format: zodTextFormat(reply, "front_desk_proposal") },
    });
    if (response.status !== "completed" || !response.usage || !response.output_parsed) throw new Error("Incomplete provider response or missing usage");
    return {
      reply: response.output_parsed,
      model: response.model,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      latencyMs: Math.round(performance.now() - start),
    };
  };
}
