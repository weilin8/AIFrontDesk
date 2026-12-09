import { readFile } from "node:fs/promises";
import { deskDatabase } from "../src/adapters/desk-database.ts";
import { provisionWorkspace } from "../src/adapters/demo-workspaces.ts";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL to a dedicated synthetic demo database");
  const { pool, checkpointPool, checkpointer } = deskDatabase(url);
  try {
    await pool.query(await readFile(new URL("../db/phase-1.sql", import.meta.url), "utf8"));
    await pool.query("CREATE SCHEMA IF NOT EXISTS desk_checkpoints");
    await checkpointer.setup();
    console.log(JSON.stringify(await provisionWorkspace(pool)));
  } finally {
    await Promise.all([pool.end(), checkpointPool.end()]);
  }
}

await main();
