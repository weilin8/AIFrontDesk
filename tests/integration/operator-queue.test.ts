import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { expect, test } from "vitest";
import { provisionWorkspace, resolveSession, resetWorkspace } from "../../src/adapters/demo-workspaces.ts";
import { inWorkspace, openConversation, recentTraces, recordExchange } from "../../src/adapters/postgres-chat.ts";
import { operatorMetrics, recordDisposition, reviewQueue } from "../../src/adapters/postgres-operator.ts";
import type { ExecutionTrace } from "../../src/contracts/operator.ts";
import { withTestSchema } from "../support/test-postgres.ts";

const now = new Date("2027-11-10T18:00:00Z");

function failedTrace(): ExecutionTrace {
  return {
    id: randomUUID(), modelVersion: "fake", promptVersion: "test", graphVersion: "test",
    response: { outcome: "failed", risk: "routine", intent: "hours", reasonCode: "missing_policy", sources: [], message: "Ask the center." },
    latencyMs: 1, tokenUsage: null, tools: [], guardrails: [],
  };
}

async function demoSessions(pool: pg.Pool) {
  const alpha = await provisionWorkspace(pool);
  const beta = await provisionWorkspace(pool);
  const parent = await resolveSession(pool, alpha.parent);
  const staff = await resolveSession(pool, alpha.staff);
  const neighbor = await resolveSession(pool, beta.staff);
  if (!parent || !staff || !neighbor) throw new Error("Missing synthetic session");
  return { parent, staff, neighbor };
}

test("operator scope, pagination, concurrent disposition, metrics, immutable traces and reset", async () => {
  await withTestSchema(async (_, schema) => {
    const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, options: `-c search_path=${schema}` });
    try {
      for (const file of ["phase-1.sql", "phase-2-read-tools.sql", "phase-2-approvals.sql", "phase-2-operator.sql", "phase-3.sql", "phase-4.sql", "phase-6.sql"]) {
        await pool.query(await readFile(new URL(`../../db/${file}`, import.meta.url), "utf8"));
      }
      const { parent, staff, neighbor } = await demoSessions(pool);
      const conversation = randomUUID();
      await openConversation(pool, parent, conversation, false);
      for (let i = 0; i < 21; i++) {
        await recordExchange(pool, parent, conversation, { question: "What are your hours?", trace: failedTrace() });
      }
      const firstPage = await reviewQueue(pool, staff, { status: "pending" }, now);
      expect(firstPage.items).toHaveLength(20);
      const id = firstPage.items[0]?.id;
      if (!id || !firstPage.nextCursor) throw new Error("Expected a review and pagination cursor");
      const secondPage = await reviewQueue(pool, staff, { cursor: firstPage.nextCursor }, now);
      expect(secondPage.items).toHaveLength(1);
      expect(firstPage.items).not.toContainEqual(secondPage.items[0]);
      expect(await reviewQueue(pool, neighbor, { cursor: firstPage.nextCursor }, now)).toEqual({ items: [], nextCursor: null });
      expect(await recordDisposition(pool, neighbor, id, "resolved", now)).toBe("missing");
      const original = await recentTraces(pool, staff);
      const results = await Promise.all([
        inWorkspace(pool, staff, client => recordDisposition(client, staff, id, "resolved", now), true),
        inWorkspace(pool, staff, client => recordDisposition(client, staff, id, "dismissed", now), true),
      ]);
      expect(results.sort()).toEqual(["conflict", "saved"]);
      const updated = (await reviewQueue(pool, staff, {}, now)).items[0]?.status;
      if (updated !== "dismissed") throw new Error("Missing disposition");
      expect(await reviewQueue(pool, staff, { status: updated }, now)).toMatchObject({ items: [{ id, status: updated }] });
      expect(await recordDisposition(pool, staff, id, updated, now)).toBe("saved");
      expect(await recentTraces(pool, staff)).toEqual(original);
      expect(await operatorMetrics(pool, staff, now)).toEqual({
        pendingReviews: 20, openGaps: 20, events: [{ topic: "hours", outcome: "failed", count: 21, origin: "observed" }],
      });
      expect(await operatorMetrics(pool, neighbor, now)).toEqual({ pendingReviews: 0, openGaps: 0, events: [] });
      expect(await resetWorkspace(pool, staff)).toBe(true);
      expect(await reviewQueue(pool, staff, {}, now)).toEqual({ items: [], nextCursor: null });
      expect(await operatorMetrics(pool, staff, now)).toEqual({ pendingReviews: 0, openGaps: 0, events: [] });
    } finally {
      await pool.end();
    }
  });
});
