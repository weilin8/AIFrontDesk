import { spawn } from "node:child_process";
import { once } from "node:events";
import { expect, test, type Browser, type Page } from "@playwright/test";
import pg from "pg";
import { provisionWorkspace } from "../../src/adapters/demo-workspaces.ts";
import { conversationResponse } from "../../src/contracts/api.ts";

async function signIn(page: Page, accessCode: string, origin = "http://127.0.0.1:4180") {
  await page.request.delete(`${origin}/api/demo/session`);
  await page.goto(`${origin}/`);
  await page.getByLabel("Demo access code").fill(accessCode);
  await page.getByRole("button", { name: "Open workspace" }).click();
  await expect(page.getByRole("navigation", { name: "Workspace" })).toBeVisible();
}

async function askForStaff(page: Page) {
  const sent = page.waitForResponse(response => response.url().endsWith("/api/chat"));
  await page.getByLabel("Your question").fill("Can I talk to a staff member?");
  await page.getByRole("button", { name: "Send" }).click();
  const conversation = conversationResponse.parse(await (await sent).json());
  const turn = conversation.turns.findLast(entry => entry.role === "assistant");
  if (!turn) throw new Error("Expected a saved exchange");
  return { path: `/api/conversations/${conversation.conversationId}`, exchangeId: turn.exchangeId };
}

function database() {
  if (!process.env.TEST_DATABASE_URL) throw new Error("Phase 4 requires TEST_DATABASE_URL");
  return new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
}

async function withWorkspace(browser: Browser, exercise: (fixture: {
  pool: pg.Pool; staff: Page; codes: { parent: string; staff: string }; neighbor: { parent: string; staff: string };
}) => Promise<void>) {
  const pool = database();
  const staff = await browser.newPage();
  try {
    const codes = await provisionWorkspace(pool);
    const neighbor = await provisionWorkspace(pool);
    await exercise({ pool, staff, codes, neighbor });
  } finally {
    await Promise.all([staff.close(), pool.end()]);
  }
}

test("parent accepts once and receives an attributed staff reply after reloading", async ({ page, browser }) => {
  await withWorkspace(browser, async ({ pool, staff, codes, neighbor }) => {
    await signIn(page, codes.parent);
    const { path, exchangeId } = await askForStaff(page);
    await expect(page.getByRole("button", { name: /Ask the office|Leave a message/ })).toBeVisible();
    await signIn(staff, codes.staff);
    if (await staff.getByRole("button", { name: "Back to cases" }).isVisible()) {
      await staff.getByRole("button", { name: "Back to cases" }).click();
    }
    if (!await staff.locator(".desk-activity").evaluate(element => element.hasAttribute("open"))) {
      await staff.locator(".desk-activity > summary").click();
    }
    await expect(staff.getByText(/Pending reviews: 0/)).toBeVisible();
    const retry = page.request.post(`${path}/handoff`, { data: { exchangeId } });
    await page.getByRole("button", { name: /Ask the office|Leave a message/ }).click();
    expect((await retry).status()).toBe(200);
    await expect(page.getByText(/The office has your message/)).toBeVisible();
    const { rows } = await pool.query<{ count: number }>("SELECT count(*)::int FROM desk_staff_handoffs WHERE exchange_id = $1", [exchangeId]);
    expect(rows[0]?.count).toBe(1);
    await page.reload();
    await expect(page.getByText(/The office has your message/)).toBeVisible();
    expect((await page.request.get(`/api/reviews/${exchangeId}`)).status()).toBe(401);
    expect((await page.request.post(`/api/reviews/${exchangeId}/reply`, { data: { reply: "follow_up" } })).status()).toBe(401);

    await signIn(staff, neighbor.staff);
    expect((await staff.request.get(`/api/reviews/${exchangeId}`)).status()).toBe(404);
    expect((await staff.request.post(`/api/reviews/${exchangeId}/reply`, { data: { reply: "follow_up" } })).status()).toBe(404);
    expect((await staff.request.get(path)).status()).toBe(401);
    await signIn(staff, neighbor.parent);
    expect((await staff.request.get(path)).status()).toBe(404);
    expect((await staff.request.post(`${path}/handoff`, { data: { exchangeId } })).status()).toBe(404);

    await signIn(staff, codes.staff);
    await staff.getByText("Parent handoff · Pending").click();
    await staff.getByText("Read conversation", { exact: true }).click();
    await expect(staff.getByRole("log").getByText("Can I talk to a staff member?")).toBeVisible();
    await staff.getByRole("button", { name: "Send staff reply" }).click();
    await expect(staff.getByText("Parent handoff · Resolved")).toBeAttached();
    if (await staff.getByRole("button", { name: "Back to cases" }).isVisible()) {
      await staff.getByRole("button", { name: "Back to cases" }).click();
    }
    if (!await staff.locator(".desk-activity").evaluate(element => element.hasAttribute("open"))) {
      await staff.locator(".desk-activity > summary").click();
    }
    await expect(staff.getByText(/Pending reviews: 0/)).toBeVisible();
    await expect(page.locator(".staff").getByText("Little Oaks staff")).toBeVisible({ timeout: 9000 });
    await expect(page.getByText(/This request is complete/)).toBeVisible();
    await expect(page.getByText(/The office has your message/)).toHaveCount(0);
    await page.reload();
    await expect(page.locator(".staff")).toHaveCount(1);
    await expect(page.getByText("I can help you get in touch with the Little Oaks office.")).toBeVisible();
  });
});

async function makePending(page: Page) {
  const target = await askForStaff(page);
  const button = page.getByRole("button", { name: /Ask the office|Leave a message/ });
  await button.click();
  await expect(button).toHaveCount(0);
  return target;
}

test("expired and explicitly closed requests leave the open queue", async ({ page, browser }) => {
  await withWorkspace(browser, async ({ pool, staff, codes }) => {
    await signIn(page, codes.parent);
    const expired = await makePending(page);
    await pool.query(`UPDATE desk_staff_handoffs
      SET requested_at = now() - interval '2 days', expires_at = now() - interval '1 day' WHERE exchange_id = $1`, [expired.exchangeId]);
    await page.getByRole("button", { name: "Refresh request status" }).click();
    await expect(page.getByText(/This staff request expired/)).toBeVisible();
    const closed = await makePending(page);
    await signIn(staff, codes.staff);
    expect((await staff.request.post(`/api/reviews/${expired.exchangeId}/reply`, { data: { reply: "follow_up" } })).status()).toBe(409);
    const wrongReplay = await staff.request.post(`/api/reviews/${closed.exchangeId}/disposition`, {
      data: { status: "resolved", replayTraceId: expired.exchangeId },
    });
    expect(wrongReplay.status()).toBe(409);
    await staff.getByText("Parent handoff · Pending").click();
    await staff.getByRole("button", { name: "Resolve", exact: true }).click();
    await expect(staff.getByText("Parent handoff · Resolved")).toBeAttached();
    if (await staff.getByRole("button", { name: "Back to cases" }).isVisible()) {
      await staff.getByRole("button", { name: "Back to cases" }).click();
    }
    await staff.getByLabel("Show cases").selectOption("all");
    await expect(staff.getByText("Parent handoff · Expired")).toBeVisible();
    expect((await staff.request.post(`/api/reviews/${closed.exchangeId}/reply`, { data: { reply: "follow_up" } })).status()).toBe(409);
    await page.reload();
    await expect(page.getByText("Staff closed this request.")).toBeVisible();
    await expect(page.getByText(/This staff request expired/)).toBeVisible();
  });
});

async function withUnavailableServer(port: number, exercise: (origin: string) => Promise<void>) {
  const origin = `http://127.0.0.1:${String(port)}`;
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL, DESK_STAFF_AVAILABILITY: "unavailable" },
    stdio: "ignore",
  });
  try {
    await expect.poll(async () => (await fetch(`${origin}/api/health`).catch(() => null))?.status).toBe(200);
    expect(child.exitCode).toBeNull();
    await exercise(origin);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await once(child, "exit");
    }
  }
}

test("a separate server restores accepted handoffs and gives direct contact when unavailable", async ({ page, browser, isMobile }) => {
  await withWorkspace(browser, async ({ codes, pool }) => {
    await signIn(page, codes.parent);
    const { path, exchangeId } = await makePending(page);
    await withUnavailableServer(isMobile ? 4183 : 4182, async origin => {
      await signIn(page, codes.parent, origin);
      await expect(page.getByRole("heading", { name: "Little Oaks office" })).toBeVisible();
      const restored = await page.request.get(`${origin}${path}`);
      expect(restored.status()).toBe(200);
      expect(await restored.json()).toMatchObject({ turns: [{ role: "parent" }, { role: "assistant", handoff: "pending", exchangeId }] });
      const fresh = await askForStaff(page);
      await expect(page.getByText("The desk can’t take an in-chat request right now.")).toBeVisible();
      await expect(page.getByRole("link", { name: /Call the center office/ })).toBeVisible();
      await expect(page.getByRole("button", { name: /Ask the office|Leave a message/ })).toHaveCount(0);
      const denied = await page.request.post(`${origin}${fresh.path}/handoff`, { data: { exchangeId: fresh.exchangeId } });
      expect(await denied.json()).toMatchObject({ turns: [{ role: "parent" }, { role: "assistant", handoff: "unavailable" }] });
      const count = await pool.query("SELECT 1 FROM desk_staff_handoffs WHERE exchange_id = $1", [fresh.exchangeId]);
      expect(count.rowCount).toBe(0);
    });
  });
});

test("parent availability follows the active staff app and permits a message while away", async ({ page, browser }) => {
  await withWorkspace(browser, async ({ staff, codes, pool }) => {
    await signIn(page, codes.parent);
    await expect(page.getByText("Staff away", { exact: true })).toBeVisible();
    await signIn(staff, codes.staff);
    await expect(page.getByText("Staff online", { exact: true })).toBeVisible();
    await setStaffVisibility(staff, false);
    await expect(page.getByText("Staff away", { exact: true })).toBeVisible();
    await setStaffVisibility(staff, true);
    await expect(page.getByText("Staff online", { exact: true })).toBeVisible();
    await staff.getByLabel("Demo availability").selectOption("away");
    await expect(page.getByText("Staff away", { exact: true })).toBeVisible();
    const { exchangeId } = await askForStaff(page);
    await page.getByRole("button", { name: "Leave a message", exact: true }).click();
    await expect(page.getByText("The office has your message. We’ll reply here.")).toBeVisible();
    expect((await page.request.post("/api/office-presence", { data: { mode: "online" } })).status()).toBe(401);
    await staff.getByLabel("Demo availability").selectOption("online");
    await setStaffVisibility(staff, false);
    await expect(page.getByText("Staff online", { exact: true })).toBeVisible();
    await setStaffVisibility(staff, true);
    await staff.getByLabel("Demo availability").selectOption("automatic");
    await expect(staff.getByText("Staff online", { exact: true })).toBeVisible();
    await pool.query(`UPDATE desk_staff_presence SET refreshed_at = clock_timestamp() - interval '1 minute'
      WHERE workspace_id = (SELECT workspace_id FROM desk_staff_handoffs WHERE exchange_id = $1)`, [exchangeId]);
    expect(await (await page.request.get("/api/office-presence")).json()).toEqual({ status: "away" });
  });
});

async function setStaffVisibility(page: Page, active: boolean) {
  const update = page.waitForResponse(response => response.url().endsWith("/api/office-presence") &&
    response.request().method() === "POST" &&
    (response.request().postDataJSON() as { active?: boolean }).active === active);
  await page.evaluate(visible => {
    Object.defineProperty(document, "hidden", { configurable: true, value: !visible });
    document.dispatchEvent(new Event("visibilitychange"));
  }, active);
  expect((await update).status()).toBe(200);
}
