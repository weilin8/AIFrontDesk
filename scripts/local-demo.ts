import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { deskDatabase } from "../src/adapters/desk-database.ts";
import { installDemoDatabase } from "./demo-database.ts";

const [option, requestedPort, ...extra] = process.argv.slice(2);
const port = requestedPort ?? "3030";
if ((option !== undefined && (option !== "--port" || requestedPort === undefined)) ||
  extra.length || !/^[1-9][0-9]{0,4}$/.test(port) || Number(port) > 65535) {
  throw new Error("Usage: npm run dev -- --port <1–65535>");
}
const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL to a dedicated synthetic demo database");

const database = deskDatabase(url);
try {
  await installDemoDatabase(database);
} finally {
  await Promise.all([database.pool.end(), database.checkpointPool.end()]);
}

const cli = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
const result = spawnSync(process.execPath, [cli, "dev", "--hostname", "127.0.0.1", "--port", port], {
  env: { ...process.env, DESK_LOCAL_DEMO_SECRET: randomBytes(32).toString("hex"), DESK_LOCAL_DEMO_PORT: port },
  stdio: "inherit",
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
