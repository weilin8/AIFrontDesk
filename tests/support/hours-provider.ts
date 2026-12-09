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
    const input = JSON.stringify((JSON.parse(body) as { input?: unknown }).input ?? "").toLowerCase();
    const route = input.includes("weather") ? "unsupported"
      : input.includes("sibling") ? "discounts"
      : input.includes("tuition") ? "tuition"
        : input.includes("lunch") ? "backup_lunch"
          : input.includes("tour") ? "tour"
            : input.includes("veterans") || input.includes("closed") ? "calendar" : "hours";
    const program = ["infant", "toddler", "preschool"].find(candidate => input.includes(candidate)) ?? null;
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({
      id: "fixture_response", object: "response", status: "completed", model: "test-hours-model",
      output: [{ type: "message", role: "assistant", status: "completed", content: [
        { type: "output_text", text: JSON.stringify({ route, program, onDate: null }), annotations: [] },
      ] }],
      usage: { input_tokens: 40, output_tokens: 8 },
    }));
  }); });
}).listen(4181, "127.0.0.1");
