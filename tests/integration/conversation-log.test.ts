import { randomUUID } from "node:crypto";
import pg from "pg";
import { expect, test } from "vitest";
import { provisionWorkspace, resetWorkspace, resolveSession } from "../../src/adapters/demo-workspaces.ts";
import { inWorkspace, openConversation, recordExchange } from "../../src/adapters/postgres-chat.ts";
import { conversationDetail, conversationLog } from "../../src/adapters/postgres-conversation-log.ts";
import { recordDisposition, reviewQueue, saveReplay } from "../../src/adapters/postgres-operator.ts";
import { saveRating } from "../../src/adapters/postgres-response-ratings.ts";
import type { ExecutionTrace } from "../../src/contracts/operator.ts";
import type { DemoSession } from "../../src/domain/demo-session.ts";
import { withTestSchema } from "../support/test-postgres.ts";
import { readFile } from "node:fs/promises";

const desk = { accepting: true, now: new Date("2027-11-10T18:00:00Z") };

async function sessions(pool: pg.Pool) {
  const alpha = await provisionWorkspace(pool);
  const beta = await provisionWorkspace(pool);
  const parent = await resolveSession(pool, alpha.parent);
  const staff = await resolveSession(pool, alpha.staff);
  const neighbor = await resolveSession(pool, beta.staff);
  const neighborParent = await resolveSession(pool, beta.parent);
  if (!parent || !staff || !neighbor || !neighborParent) throw new Error("Missing synthetic sessions");
  return { parent, staff, neighbor, neighborParent };
}

async function withLog(exercise: (pool: pg.Pool, fixture: Awaited<ReturnType<typeof sessions>>) => Promise<void>) {
  await withTestSchema(async (_, schema) => {
    const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, options: `-c search_path=${schema}` });
    try {
      for (const file of ["phase-1.sql", "phase-2-read-tools.sql", "phase-2-approvals.sql", "phase-2-operator.sql", "phase-3.sql", "phase-4.sql", "phase-6.sql"]) {
        await pool.query(await readFile(new URL(`../../db/${file}`, import.meta.url), "utf8"));
      }
      await exercise(pool, await sessions(pool));
    } finally {
      await pool.end();
    }
  });
}

function trace(outcome: "failed" | "clarification_required", tokenUsage: ExecutionTrace["tokenUsage"]): ExecutionTrace {
  return {
    id: randomUUID(), modelVersion: "fixture", promptVersion: "test", graphVersion: "test", latencyMs: 12,
    tokenUsage, tools: [], guardrails: [],
    response: { outcome, reasonCode: "test", risk: "routine", intent: "hours", sources: [], message: "Which date?" },
  };
}

async function chat(pool: pg.Pool, parent: DemoSession, saved = trace("clarification_required", null)) {
  const id = randomUUID();
  await openConversation(pool, parent, id, false);
  await recordExchange(pool, parent, id, { question: "Are you open?", trace: saved });
  return { id, trace: saved };
}

test("log pages and filters cover all retained chats, with scoped details and distinct replay and usage", async () => {
  await withLog(async (pool, { parent, staff, neighbor, neighborParent }) => {
    const old = await chat(pool, parent, trace("clarification_required", { input: 0, output: 0 }));
    const replay = trace("failed", { input: 7, output: 3 });
    await saveReplay(pool, staff, old.trace.id, replay);
    const second = trace("failed", null);
    await recordExchange(pool, parent, old.id, { question: "Tomorrow?", trace: second });
    for (let i = 0; i < 20; i++) await chat(pool, parent);
    const unrelated = await chat(pool, neighborParent);
    const first = await conversationLog(pool, staff, {});
    expect(first.items).toHaveLength(20);
    expect(first.items.some(item => item.id === old.id)).toBe(false);
    expect(await conversationLog(pool, staff, { cursor: first.nextCursor ?? "" })).toMatchObject({
      items: [{ id: old.id, latestOutcome: "failed" }], nextCursor: null,
    });
    expect(await conversationLog(pool, staff, { outcome: "failed" })).toMatchObject({ items: [{ id: old.id }] });
    expect(await conversationLog(pool, staff, { cursor: unrelated.id })).toEqual({ items: [], nextCursor: null });
    expect(await conversationDetail(pool, neighbor, old.id, desk)).toBeNull();
    expect(await conversationDetail(pool, staff, old.id, desk)).toMatchObject({
      conversation: { conversationId: old.id, turns: [{ role: "parent" }, { role: "assistant" }, { role: "parent" }, { role: "assistant" }] },
      exchanges: [{ trace: old.trace, rating: null, replays: [{ trace: replay }] }, { trace: second, replays: [] }],
    });
  });
});

test("rating retries and disposition preserve original evidence, transcripts and scoped reset", async () => {
  await withLog(async (pool, { parent, staff, neighbor, neighborParent }) => {
    const target = await chat(pool, parent);
    const otherChat = await chat(pool, parent, trace("failed", null));
    const neighborChat = await chat(pool, neighborParent);
    const original = await conversationDetail(pool, staff, target.id, desk);
    const feedback = { exchangeId: target.trace.id, rating: "needs_improvement", note: "Ask for the date directly." } as const;
    expect(await saveRating(pool, neighbor, target.id, feedback)).toBe("missing");
    expect(await saveRating(pool, staff, otherChat.id, feedback)).toBe("missing");
    const results = await Promise.all(Array.from({ length: 3 }, () =>
      inWorkspace(pool, staff, client => saveRating(client, staff, target.id, feedback), true)));
    expect(results[0]).toMatchObject({ rating: feedback.rating, note: feedback.note, staffId: staff.actorId });
    expect(results).toEqual([results[0], results[0], results[0]]);
    expect(await saveRating(pool, staff, target.id, { exchangeId: target.trace.id, rating: "good" })).toBe("conflict");
    expect(await saveRating(pool, neighbor, neighborChat.id, { exchangeId: neighborChat.trace.id, rating: "good" })).toMatchObject({ rating: "good" });

    const existingFeedback = { ...feedback, exchangeId: otherChat.trace.id };
    await saveRating(pool, staff, otherChat.id, existingFeedback);
    const pending = await reviewQueue(pool, staff, { status: "pending" }, desk.now);
    expect(pending.items).toMatchObject([
      { id: otherChat.trace.id, reason: "test", feedback: { note: feedback.note } },
      { id: target.trace.id, reason: "response_feedback", feedback: { note: feedback.note } },
    ]);
    expect(await reviewQueue(pool, neighbor, {}, desk.now)).toEqual({ items: [], nextCursor: null });
    expect(await inWorkspace(pool, staff, client => recordDisposition(client, staff, target.trace.id, "resolved", desk.now), true)).toBe("saved");
    expect(await saveRating(pool, staff, target.id, feedback)).toEqual(results[0]);
    const updated = await conversationDetail(pool, staff, target.id, desk);
    expect(updated?.conversation).toEqual(original?.conversation);
    expect(updated?.exchanges[0]?.trace).toEqual(target.trace);
    expect(updated?.exchanges[0]?.review?.status).toBe("resolved");
    expect((await reviewQueue(pool, staff, { status: "pending" }, desk.now)).items).toHaveLength(1);

    expect(await resetWorkspace(pool, staff)).toBe(true);
    expect((await pool.query("SELECT 1 FROM desk_response_ratings WHERE workspace_id = $1", [staff.workspaceId])).rowCount).toBe(0);
    expect(await conversationDetail(pool, staff, target.id, desk)).toBeNull();
    expect(await conversationDetail(pool, neighbor, neighborChat.id, desk)).toMatchObject({ exchanges: [{ rating: { rating: "good" } }] });
  });
});
