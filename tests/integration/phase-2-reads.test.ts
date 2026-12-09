import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { validateDataset } from "../../evals/contract.ts";
import { phase2ReadFixtures } from "../../evals/phase-2-read-fixtures.ts";
import { provisionWorkspace, resolveSession } from "../../src/adapters/demo-workspaces.ts";
import { postgresReadTools } from "../../src/adapters/postgres-read-tools.ts";
import { withTestSchema } from "../support/test-postgres.ts";

test("representative evaluation inputs resolve to exact seeded values and versions", async () => {
  const corpus = validateDataset(JSON.parse(await readFile(new URL("../../evals/cases.v1.json", import.meta.url), "utf8")));
  const caseIds = new Set(corpus.cases.map(sample => sample.id));
  await withTestSchema(async (pool, schema) => {
    const client = await pool.connect();
    try {
      await client.query(`SET search_path TO "${schema}"`);
      for (const file of ["phase-1.sql", "phase-2-read-tools.sql"]) {
        await client.query(await readFile(new URL(`../../db/${file}`, import.meta.url), "utf8"));
      }
      const keys = await provisionWorkspace(client);
      const session = await resolveSession(client, keys.parent);
      if (!session) throw new Error("Missing synthetic parent session");
      const context = { ...session, conversationId: session.actorId, clock: { now: () => new Date(corpus.clock) } };
      const tools = postgresReadTools(client);
      for (const fixture of phase2ReadFixtures) {
        expect(caseIds, fixture.caseId).toContain(fixture.caseId);
        expect(await tools[fixture.tool](context, fixture.input), fixture.caseId).toMatchObject(fixture.expected);
      }
      const { rows } = await client.query<{ count: number }>("SELECT count(*)::int FROM desk_exchanges");
      expect(rows).toEqual([{ count: 0 }]);
    } finally {
      client.release();
    }
  });
});
