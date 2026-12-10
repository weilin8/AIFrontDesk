import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "vitest";
import { openAIFrontDesk } from "../../src/adapters/openai-front-desk.ts";

type Fixture = { baseURL: string; bodies: string[]; respond: (payload: unknown) => void; close: () => Promise<void> };

async function fixture(): Promise<Fixture> {
  const bodies: string[] = [];
  let payload: unknown = {};
  const server = createServer((request, response: ServerResponse) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", chunk => { body += String(chunk); });
    request.on("end", () => {
      bodies.push(body);
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(payload));
    });
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  return {
    baseURL: `http://127.0.0.1:${String(address.port)}`,
    bodies,
    respond(next) { payload = next; },
    close: () => new Promise<void>(resolve => { server.close(() => { resolve(); }); }),
  };
}

function completed() {
  return {
    id: "fixture_response", object: "response", status: "completed", model: "fixture-model",
    output: [{ type: "message", role: "assistant", status: "completed", content: [
      { type: "output_text", text: JSON.stringify({ route: "hours", program: null, onDate: null, handbook: false, handbookQuestion: null, secondRoute: null }), annotations: [] },
    ] }],
    usage: { input_tokens: 3, output_tokens: 1, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 } },
  };
}

function maxOutputTokens(body: string): number | null {
  const parsed: unknown = JSON.parse(body);
  if (typeof parsed !== "object" || parsed === null || !("max_output_tokens" in parsed)) return null;
  const value = parsed.max_output_tokens;
  return typeof value === "number" ? value : null;
}

test("classify leaves room for a verbose provider preamble", async () => {
  const server = await fixture();
  try {
    server.respond(completed());
    const model = openAIFrontDesk("fixture-key", "fixture-model", server.baseURL);
    await expect(model.classify("What are your hours?")).resolves.toMatchObject({ route: "hours", modelVersion: "fixture-model" });
    expect(server.bodies).toHaveLength(1);
    expect(maxOutputTokens(server.bodies[0] ?? "")).toBeGreaterThanOrEqual(2048);
  } finally {
    await server.close();
  }
});

test("classify names the incomplete reason when no proposal was parsed", async () => {
  const server = await fixture();
  try {
    server.respond({
      id: "fixture_response", object: "response", status: "incomplete", model: "fixture-model",
      incomplete_details: { reason: "max_output_tokens" }, output: [], usage: null, error: null,
    });
    const model = openAIFrontDesk("fixture-key", "fixture-model", server.baseURL);
    await expect(model.classify("We forgot lunch today. Is backup available?")).rejects.toThrow("max_output_tokens");
  } finally {
    await server.close();
  }
});
