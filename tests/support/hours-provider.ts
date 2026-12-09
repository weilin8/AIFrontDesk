import { createServer } from "node:http";
import { setTimeout } from "node:timers/promises";
import { deskDatabase } from "../../src/adapters/desk-database.ts";
import { readFile } from "node:fs/promises";

async function prepare() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("Phase 1 browser tests require TEST_DATABASE_URL");
  const { pool, checkpointPool, checkpointer } = deskDatabase(url);
  try {
    await pool.query(await readFile(new URL("../../db/phase-1.sql", import.meta.url), "utf8"));
    await pool.query("CREATE SCHEMA IF NOT EXISTS desk_checkpoints");
    await checkpointer.setup();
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
  request.resume();
  void setTimeout(50).then(() => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({
      id: "fixture_response", object: "response", status: "completed", model: "test-hours-model",
      output: [{ type: "message", role: "assistant", status: "completed", content: [
        { type: "output_text", text: JSON.stringify({ route: "policy_search" }), annotations: [] },
      ] }],
      usage: { input_tokens: 40, output_tokens: 8 },
    }));
  });
}).listen(4181, "127.0.0.1");
