import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { expect, test } from "vitest";
import { provisionWorkspace, resolveSession, resetWorkspace } from "../../src/adapters/demo-workspaces.ts";
import { policyStore } from "../../src/adapters/postgres-policy.ts";
import { withTestSchema } from "../support/test-postgres.ts";

test("publishes one concurrent version and resets only the authorized workspace", async () => {
  await withTestSchema(async (pool, schema) => {
    const client = await pool.connect();
    const concurrent = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, options: `-c search_path=${schema}` });
    try {
      await client.query(`SET search_path TO "${schema}"`);
      await client.query(await readFile(new URL("../../db/phase-1.sql", import.meta.url), "utf8"));
      const alpha = await provisionWorkspace(client);
      const beta = await provisionWorkspace(client);
      const parent = await resolveSession(client, alpha.parent);
      const staff = await resolveSession(client, alpha.staff);
      const neighbor = await resolveSession(client, beta.parent);
      if (!parent || !staff || !neighbor) throw new Error("Demo sessions must be provisioned");
      const policies = policyStore(client);
      const change = { expectedVersion: 1, title: "New hours", content: "08:00–17:00", audience: "all" as const, effectiveFrom: "2027-01-01", effectiveUntil: null };
      expect(await policies.publish(parent, parent.hoursPolicyId, change)).toBeNull();
      expect(await policies.publish(staff, neighbor.hoursPolicyId, change)).toBeNull();
      expect(await policies.publish(staff, randomUUID(), change)).toBeNull();
      const [first, second] = await Promise.all([policyStore(concurrent).publish(staff, staff.hoursPolicyId, change), policyStore(concurrent).publish(staff, staff.hoursPolicyId, change)]);
      expect([first, second].filter(Boolean)).toHaveLength(1);
      expect(await policies.read(parent, "2027-11-10")).toMatchObject({ body: "08:00–17:00", source: { version: 2 } });
      expect(await policies.read(parent, "2026-12-08")).toMatchObject({ source: { version: 1 } });
      expect(await policies.read(neighbor, "2027-11-10")).toMatchObject({ source: { version: 1 } });
      expect(await resetWorkspace(client, parent)).toBe(false);
      expect(await resetWorkspace(client, staff)).toBe(true);
      const resetParent = await resolveSession(client, alpha.parent);
      expect(resetParent?.workspaceId).not.toBe(parent.workspaceId);
      expect(await policies.read(parent, "2027-11-10")).toBeNull();
      if (!resetParent) throw new Error("Reset must preserve the sign-in capability");
      expect(await policies.read(resetParent, "2027-11-10")).toMatchObject({ source: { version: 1 } });
      expect(await policies.read(neighbor, "2027-11-10")).toMatchObject({ source: { version: 1 } });
    } finally {
      client.release();
      await concurrent.end();
    }
  });
});
