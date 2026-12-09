import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { provisionWorkspace, resetWorkspace, resolveSession } from "../../src/adapters/demo-workspaces.ts";
import { postgresReadTools } from "../../src/adapters/postgres-read-tools.ts";
import { expectReadTools, readClock } from "../support/read-tools-contract.ts";
import { withTestSchema } from "../support/test-postgres.ts";

test("the seeded Postgres read tools pass the adapter contract and reset in scope", async () => {
  await withTestSchema(async (pool, schema) => {
    const client = await pool.connect();
    try {
      await client.query(`SET search_path TO "${schema}"`);
      await client.query(await readFile(new URL("../../db/phase-1.sql", import.meta.url), "utf8"));
      const alpha = await provisionWorkspace(client);
      const beta = await provisionWorkspace(client);
      const parent = await resolveSession(client, alpha.parent);
      const staff = await resolveSession(client, alpha.staff);
      const neighbor = await resolveSession(client, beta.parent);
      if (!parent || !staff || !neighbor) throw new Error("Demo sessions must exist");
      const migration = await readFile(new URL("../../db/phase-2-read-tools.sql", import.meta.url), "utf8");
      await client.query(migration);
      await client.query(migration);
      const tools = postgresReadTools(client);
      const context = { ...parent, conversationId: randomUUID(), clock: readClock };
      await expectReadTools(tools, context);
      expect(await tools.calendar(context, { onDate: "2027-07-06" })).toMatchObject({
        status: "ok", data: { status: "open", opensAt: "2027-07-06T14:30:00Z", closesAt: "2027-07-07T00:30:00Z" },
      });
      const slotStart = { now: () => new Date("2027-11-15T18:00:00Z") };
      expect(await tools.tourAvailability({ ...context, clock: slotStart }, { onDate: "2027-11-15" })).toMatchObject({
        status: "stale", sources: [{ type: "tour_slot", version: 1 }],
      });
      const topic = { topic: "backup_lunch", onDate: "2027-11-10" };
      expect(await tools.policySearch({ ...context, workspaceId: neighbor.workspaceId }, topic)).toMatchObject({ status: "forbidden", sources: [] });
      expect(await tools.policySearch({ ...context, centerId: randomUUID() }, topic)).toMatchObject({ status: "forbidden", sources: [] });
      expect(await tools.meals(context, { onDate: "2027-11-09" })).toMatchObject({ status: "stale", sources: [{ version: 1 }] });
      expect(await tools.policySearch(context, { ...topic, topic: "discounts" })).toMatchObject({ status: "not_found" });
      expect(await tools.tuition(context, { program: "infant", onDate: "2027-01-01" })).toMatchObject({
        status: "ok", data: { amountInCents: 175000 }, sources: [{ version: 1 }],
      });
      await client.query(`INSERT INTO desk_policy_versions
        (workspace_id, center_id, policy_id, version, title, body, audience, topic, effective_from)
        VALUES ($1, $2, $3, 1, 'Staff guidance', 'Internal note.', 'staff', 'backup_lunch', '2027-01-01')`,
      [parent.workspaceId, parent.centerId, randomUUID()]);
      expect(await tools.policySearch(context, topic)).toMatchObject({ status: "ok" });
      expect(await tools.policySearch({ ...staff, conversationId: randomUUID(), clock: readClock }, topic)).toMatchObject({
        status: "conflict", sources: [{ type: "policy" }, { type: "policy" }],
      });
      expect(await resetWorkspace(client, staff)).toBe(true);
      const resetParent = await resolveSession(client, alpha.parent);
      if (!resetParent) throw new Error("Reset must preserve the sign-in capability");
      expect(await tools.policySearch(context, topic)).toMatchObject({ status: "forbidden" });
      await expectReadTools(tools, { ...context, ...resetParent });
      await expectReadTools(tools, { ...context, ...neighbor });
    } finally {
      client.release();
    }
  });
});
