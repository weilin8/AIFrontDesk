import { installDemoDatabase } from "./demo-database.ts";
import { deskDatabase } from "../src/adapters/desk-database.ts";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL to a dedicated synthetic demo database");
  const database = deskDatabase(url);
  const { pool, checkpointPool } = database;
  try {
    await installDemoDatabase(database);
  } finally {
    await Promise.all([pool.end(), checkpointPool.end()]);
  }
}

await main();
