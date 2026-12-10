import { readFile } from "node:fs/promises";
import type { deskDatabase } from "../src/adapters/desk-database.ts";

const migrations = ["phase-1.sql", "phase-2-read-tools.sql", "phase-2-approvals.sql", "phase-2-operator.sql", "phase-3.sql", "handbook.sql", "phase-4.sql", "phase-5.sql", "phase-6.sql", "desk-presence.sql"];

export async function installDemoDatabase({ pool, checkpointer }: ReturnType<typeof deskDatabase>) {
  for (const file of migrations) {
    await pool.query(await readFile(new URL(`../db/${file}`, import.meta.url), "utf8"));
  }
  await pool.query("CREATE SCHEMA IF NOT EXISTS desk_checkpoints");
  await checkpointer.setup();
}
