import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { provisionWorkspace, resolveSession } from "../../src/adapters/demo-workspaces.ts";
import { openConversation, recordExchange } from "../../src/adapters/postgres-chat.ts";
import { saveReplay } from "../../src/adapters/postgres-operator.ts";
import type { ExecutionTrace } from "../../src/contracts/operator.ts";
import type { SourceRef } from "../../src/contracts/sources.ts";

const oldest = "Can someone from the office help me?";
const note = "Give a clearer next step for reaching the office.";
const staffMessage = "The Little Oaks office can help with this question.";
const originalMessage = "I can help you get in touch with the Little Oaks office.";

function trace(message: string, tokenUsage: ExecutionTrace["tokenUsage"], source: SourceRef): ExecutionTrace {
  return {
    id: randomUUID(), modelVersion: "demo-model", promptVersion: "demo-prompt", graphVersion: "demo-graph",
    latencyMs: 37, tokenUsage, tools: [{ name: "policy", outcome: "ok", latencyMs: 12 }],
    guardrails: [{ name: "server_owned_scope", passed: true }],
    response: { outcome: "answered", intent: "hours", risk: "routine", message, reasonCode: "published_policy", sources: [source] },
  };
}

async function signIn(page: Page, accessCode: string) {
  const response = await page.request.post("/api/demo/session", { data: { accessCode } });
  expect(response.status()).toBe(200);
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Workspace" })).toBeVisible();
}

async function fixture(pool: pg.Pool) {
  const workspace = await provisionWorkspace(pool);
  const neighbor = await provisionWorkspace(pool);
  const parent = await resolveSession(pool, workspace.parent);
  const staff = await resolveSession(pool, workspace.staff);
  if (!parent || !staff) throw new Error("Missing synthetic sessions");
  const { rows } = await pool.query<{ id: string }>("SELECT hours_policy_id AS id FROM desk_workspaces WHERE (id, center_id) = ($1, $2)",
    [staff.workspaceId, staff.centerId]);
  const recordId = rows[0]?.id;
  if (!recordId) throw new Error("Missing seeded hours");
  const source = { type: "policy", recordId, title: "Regular weekday hours", version: 1, effectiveFrom: "2000-01-01", effectiveUntil: null } as const;
  const id = randomUUID();
  const original = trace(originalMessage, { input: 0, output: 0 }, source);
  const positive = trace("The office opens at 7:30 a.m.", null, source);
  await openConversation(pool, parent, id, false);
  await recordExchange(pool, parent, id, { question: oldest, trace: original });
  await pool.query(`INSERT INTO desk_staff_handoffs
    (workspace_id, center_id, exchange_id, requested_at, expires_at, replied_at, reply_message, staff_id)
    VALUES ($1, $2, $3, now(), now() + interval '1 day', now(), $4, $5)`,
  [staff.workspaceId, staff.centerId, original.id, staffMessage, staff.actorId]);
  await saveReplay(pool, staff, original.id, trace("Replay: try the Little Oaks desk.", { input: 32, output: 8 }, source));
  await recordExchange(pool, parent, id, { question: "When does the office open?", trace: positive });
  for (let i = 0; i < 20; i++) {
    const newer = randomUUID();
    await openConversation(pool, parent, newer, false);
    await recordExchange(pool, parent, newer, { question: `Newer hours question ${String(i + 1)}`, trace: trace("Opening hours are available.", null, source) });
  }
  return { workspace, neighbor, id, original, positive };
}

async function openOldest(page: Page) {
  await page.getByRole("button", { name: "Responses", exact: true }).click();
  await page.getByText("Observed outcomes", { exact: true }).first().click();
  await expect(page.getByRole("region", { name: "Observed outcomes" }).getByText("Answered · 22")).toBeVisible();
  const old = page.locator(".desk-row").getByText(oldest, { exact: true });
  await expect(page.getByRole("button", { name: "Load more responses" })).toBeVisible();
  await expect(old).toHaveCount(0);
  await page.getByRole("button", { name: "Load more responses" }).click();
  await old.click();
  return page.getByRole("region", { name: "Response detail" });
}

async function rateOldest(page: Page) {
  const detail = await openOldest(page);
  await detail.getByText("Read conversation", { exact: true }).click();
  await expect(detail.getByText(staffMessage)).toBeVisible();
  await expect(detail.getByText("Input tokens: 0 · Output tokens: 0", { exact: true })).toBeVisible();
  const reply = detail.locator(".reply-inspection");
  const original = reply.locator("details").filter({ has: page.getByText("Original response and evidence", { exact: true }) });
  await original.locator("summary").click();
  await expect(original.getByText("Regular weekday hours · Version 1 · Effective 2000-01-01")).toBeVisible();
  await expect(original.getByText("policy · ok · 12 ms")).toBeVisible();
  await expect(original.getByText("Model demo-model · Prompt demo-prompt · Graph demo-graph")).toBeVisible();
  await reply.getByText(/Read-only replay/).click();
  await expect(reply.getByText("Replay: try the Little Oaks desk.")).toBeVisible();
  await expect(reply.getByText("Input tokens: 32 · Output tokens: 8")).toBeVisible();
  if (await page.getByRole("button", { name: "Back to responses" }).isVisible()) {
    await page.getByRole("button", { name: "Back to responses" }).click();
  }
  await page.locator(".desk-row").getByText("When does the office open?", { exact: true }).click();
  const secondReply = detail.locator(".reply-inspection");
  await expect(secondReply.getByText("Input tokens: Unavailable · Output tokens: Unavailable", { exact: true })).toBeVisible();
  await secondReply.getByRole("button", { name: "Good", exact: true }).click();
  await expect(secondReply.locator(".rating-attribution").getByText("Good", { exact: true })).toBeVisible();
  if (await page.getByRole("button", { name: "Back to responses" }).isVisible()) {
    await page.getByRole("button", { name: "Back to responses" }).click();
  }
  await page.locator(".desk-row").getByText(oldest, { exact: true }).click();
  await reply.getByRole("button", { name: "Needs improvement" }).click();
  await reply.getByRole("button", { name: "Save feedback" }).click();
  await expect(reply.getByLabel("What should improve?")).toBeFocused();
  await reply.getByLabel("What should improve?").fill(note);
  await reply.getByRole("button", { name: "Save feedback" }).click();
  await expect(reply.getByText("Rating saved.")).toBeVisible();
  await reply.getByRole("button", { name: "Open case in Needs attention" }).click();
  await expect(page.getByText(note)).toBeVisible();
}

test("staff inspect older turns, rate both ways and follow durable feedback without changing the chat", async ({ page, browser }) => {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("Phase 6 requires TEST_DATABASE_URL");
  const pool = new pg.Pool({ connectionString: url });
  const outsider = await browser.newPage();
  try {
    const { workspace, neighbor, id, original, positive } = await fixture(pool);
    await signIn(page, workspace.staff);
    await rateOldest(page);
    await page.reload();
    await expect(page.locator(".desk-row").getByText("Response feedback · Pending", { exact: true })).toHaveCount(1);
    await page.locator(".desk-row").getByText("Response feedback · Pending", { exact: true }).click();
    await expect(page.getByText(note)).toBeVisible();
    await page.getByText("Read conversation", { exact: true }).click();
    await expect(page.getByRole("log").getByText(originalMessage)).toBeVisible();
    const path = `/api/staff/conversations/${id}`;
    const data = { exchangeId: original.id, rating: "needs_improvement", note };
    expect((await page.request.post(`${path}/ratings`, { data })).status()).toBe(200);
    expect((await page.request.post(`${path}/ratings`, { data: { ...data, note: "Rewrite the answer." } })).status()).toBe(409);
    const logged = await (await page.request.get(path)).json() as unknown;
    expect(logged).toMatchObject({ exchanges: [{ trace: original, rating: { note } }, { trace: positive, rating: { rating: "good" } }] });

    await signIn(outsider, workspace.parent);
    expect((await outsider.request.get("/api/staff/conversations")).status()).toBe(401);
    expect((await outsider.request.get("/api/staff/responses")).status()).toBe(401);
    expect((await outsider.request.get(path)).status()).toBe(401);
    expect((await outsider.request.post(`${path}/ratings`, { data })).status()).toBe(401);
    await signIn(outsider, neighbor.staff);
    expect(await (await outsider.request.get("/api/staff/conversations")).json()).toEqual({ items: [], nextCursor: null });
    expect(await (await outsider.request.get("/api/staff/responses")).json()).toEqual({ items: [], nextCursor: null });
    expect((await outsider.request.get(path)).status()).toBe(404);
    expect((await outsider.request.post(`${path}/ratings`, { data })).status()).toBe(404);
  } finally {
    await Promise.all([outsider.close(), pool.end()]);
  }
});
