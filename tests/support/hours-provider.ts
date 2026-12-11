import { createServer } from "node:http";
import { setTimeout } from "node:timers/promises";
import { deskDatabase } from "../../src/adapters/desk-database.ts";
import { installDemoDatabase } from "../../scripts/demo-database.ts";

async function prepare() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("Phase 1 browser tests require TEST_DATABASE_URL");
  const database = deskDatabase(url);
  const { pool, checkpointPool } = database;
  try {
    await installDemoDatabase(database);
  } finally {
    await Promise.all([pool.end(), checkpointPool.end()]);
  }
}

await prepare();

const routes = [
  [/weather/, "unsupported"], [/sibling/, "discounts"], [/tuition/, "tuition"],
  [/blanket/, "hours"], [/lunch/, "backup_lunch"], [/tour/, "tour"], [/veterans|closed/, "calendar"],
] as const;

function fixtureAnswer(body: string) {
  const request = JSON.parse(body) as { input?: unknown; text?: { format?: { name?: string } } };
  if (request.text?.format?.name === "handbook_answer") {
    const { question } = JSON.parse(String(request.input)) as { question: string };
    if (!question.toLowerCase().includes("blanket")) {
      return { answer: "No supporting handbook answer.", citations: [], supported: false };
    }
    return {
      answer: "Preschool rest begins at 1:00 p.m. Pacific time. Send a small labeled blanket in a bag.",
      citations: ["00000000-0000-4000-8000-000000000001"], supported: true,
    };
  }
  return classify(JSON.stringify(request.input ?? "").toLowerCase());
}

function classify(input: string) {
  return {
    route: routes.find(([pattern]) => pattern.test(input))?.[1] ?? "hours",
    program: ["infant", "toddler", "preschool"].find(candidate => input.includes(candidate)) ?? null,
    onDate: input.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0] ?? null,
    handbook: false,
    handbookQuestion: null,
    secondRoute: null,
  };
}

createServer((request, response) => {
  if (request.url === "/ready") {
    response.writeHead(200).end();
    return;
  }
  if (request.method !== "POST" || request.url !== "/v1/responses") {
    response.writeHead(404).end();
    return;
  }
  let body = "";
  request.setEncoding("utf8");
  request.on("data", chunk => { body += String(chunk); });
  request.on("end", () => { void setTimeout(50).then(() => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({
      id: "fixture_response", object: "response", status: "completed", model: "test-hours-model",
      output: [{ type: "message", role: "assistant", status: "completed", content: [
        { type: "output_text", text: JSON.stringify(fixtureAnswer(body)), annotations: [] },
      ] }],
      usage: { input_tokens: 40, output_tokens: 8 },
    }));
  }); });
}).listen(4181, "127.0.0.1");
