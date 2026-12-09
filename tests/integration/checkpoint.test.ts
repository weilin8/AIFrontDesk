import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { withTestSchema } from "../support/test-postgres.ts";

const run = promisify(execFile);

async function invokeWorker(...args: string[]): Promise<unknown> {
  const { stdout } = await run(process.execPath, ["tests/support/checkpoint-worker.ts", ...args], { timeout: 10_000 });
  return JSON.parse(stdout);
}

test.each(["approved", "rejected"])("Postgres persists an interrupt across Node processes (%s)", async decision => {
  await withTestSchema(async (_pool, schema) => {
    const thread = randomUUID();
    const proposal = "Fictional policy response for review";
    expect(await invokeWorker("start", schema, thread)).toEqual({
      values: { proposal, decision: "pending" },
      next: ["review"],
    });
    expect(await invokeWorker("resume", schema, thread, decision)).toEqual({
      values: { proposal, decision },
      next: [],
    });
  });
});
