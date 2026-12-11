import { spawn } from "node:child_process";
import { once } from "node:events";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { browserDemoClock, browserDemoSecret, browserSession, profileApi, signIn } from "../support/browser-profiles.ts";
import { conversationResponse } from "../../src/contracts/api.ts";
import { publishBrowserEvidence } from "../support/phase-three-evidence.ts";

async function sendParentMessage(page: Page, question = "Can I talk to a staff member?") {
  const sent = page.waitForResponse(response => response.url().endsWith("/api/chat"));
  await page.getByLabel("Your question").fill(question);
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

async function withWorkspace(page: Page, exercise: (fixture: { pool: pg.Pool; staff: Page }) => Promise<void>) {
  const pool = database();
  const staff = await page.context().newPage();
  try {
    await signIn(page, "parent");
    await exercise({ pool, staff });
  } finally {
    await Promise.all([staff.close(), pool.end()]);
  }
}

async function sendCustomReply(staff: Page, message: string) {
  const picker = staff.getByLabel("Reply in this conversation");
  const composer = staff.getByLabel("Custom message");
  const send = staff.getByRole("button", { name: "Send staff reply" });
  await picker.selectOption("custom");
  await expect(send).toBeDisabled();
  await composer.fill(message);
  await picker.selectOption("follow_up");
  await expect(composer).toHaveCount(0);
  await picker.selectOption("custom");
  await expect(composer).toHaveValue(message);
  await send.click();
}

test("parent accepts once and receives an attributed staff reply after reloading", async ({ page, browser }) => {
  await withWorkspace(page, async ({ pool, staff }) => {
    const { path, exchangeId } = await sendParentMessage(page);
    await expect(page.getByRole("button", { name: /Ask the office|Leave a message/ })).toBeVisible();
    await signIn(staff, "staff");
    if (await staff.getByRole("button", { name: "Back to cases" }).isVisible()) {
      await staff.getByRole("button", { name: "Back to cases" }).click();
    }
    if (!await staff.locator(".desk-activity").evaluate(element => element.hasAttribute("open"))) {
      await staff.locator(".desk-activity > summary").click();
    }
    await expect(staff.getByText(/Pending reviews: 0/)).toBeVisible();
    const retry = page.request.post(profileApi(page, `${path}/handoff`), { data: { exchangeId } });
    await page.getByRole("button", { name: /Ask the office|Leave a message/ }).click();
    expect((await retry).status()).toBe(200);
    await expect(page.getByText(/The office has your message/)).toBeVisible();
    const { rows } = await pool.query<{ count: number }>("SELECT count(*)::int FROM desk_staff_handoffs WHERE exchange_id = $1", [exchangeId]);
    expect(rows[0]?.count).toBe(1);
    await page.reload();
    await expect(page.getByText(/The office has your message/)).toBeVisible();
    expect((await page.request.get(profileApi(page, `/api/reviews/${exchangeId}`))).status()).toBe(401);
    expect((await page.request.post(profileApi(page, `/api/reviews/${exchangeId}/reply`), { data: { reply: "follow_up" } })).status()).toBe(401);

    const neighbor = await browser.newPage();
    try {
      await signIn(neighbor, "staff");
      expect((await neighbor.request.get(profileApi(neighbor, `/api/reviews/${exchangeId}`))).status()).toBe(404);
      expect((await neighbor.request.post(profileApi(neighbor, `/api/reviews/${exchangeId}/reply`), { data: { reply: "follow_up" } })).status()).toBe(404);
      expect((await neighbor.request.get(profileApi(neighbor, path))).status()).toBe(401);
      await signIn(neighbor, "parent");
      expect((await neighbor.request.get(profileApi(neighbor, path))).status()).toBe(404);
      expect((await neighbor.request.post(profileApi(neighbor, `${path}/handoff`), { data: { exchangeId } })).status()).toBe(404);
    } finally {
      await neighbor.close();
    }

    await staff.reload();
    await staff.getByText("Parent handoff · Pending").click();
    await staff.getByText("Read conversation", { exact: true }).click();
    await expect(staff.getByRole("log").getByText("Can I talk to a staff member?")).toBeVisible();
    const customMessage = "I checked with the classroom. You can drop off the blanket at noon.";
    await sendCustomReply(staff, customMessage);
    await expect(staff.getByText("Parent handoff · Resolved")).toBeAttached();
    if (await staff.getByRole("button", { name: "Back to cases" }).isVisible()) {
      await staff.getByRole("button", { name: "Back to cases" }).click();
    }
    if (!await staff.locator(".desk-activity").evaluate(element => element.hasAttribute("open"))) {
      await staff.locator(".desk-activity > summary").click();
    }
    await expect(staff.getByText(/Pending reviews: 0/)).toBeVisible();
    await expect(page.locator(".staff").getByText("Little Oaks staff")).toBeVisible({ timeout: 9000 });
    await expect(page.locator(".staff")).toContainText(customMessage);
    await expect(page.getByText(/This request is complete/)).toBeVisible();
    await expect(page.getByText(/The office has your message/)).toHaveCount(0);
    await page.reload();
    await expect(page.locator(".staff")).toHaveCount(1);
    await expect(page.getByText("I can help you get in touch with the Little Oaks office.")).toBeVisible();
    await expectStaffReplyThanks(page, staff);
  });
});

async function expectStaffReplyThanks(parent: Page, staff: Page) {
  await sendParentMessage(parent, "Thank you");
  await expect(parent.getByRole("log").getByText("You’re welcome!")).toBeVisible();
  await expect(parent.getByRole("button", { name: /Ask the office|Leave a message/ })).toHaveCount(0);
  await expect(parent.getByText("Staff replied. This request is complete.")).toBeVisible();
  const response = await staff.request.get(profileApi(staff, "/api/reviews?status=pending"));
  expect(response.ok()).toBe(true);
  expect(await response.json()).toMatchObject({ items: [] });
}

async function makePending(page: Page) {
  const target = await sendParentMessage(page);
  const button = page.getByRole("button", { name: /Ask the office|Leave a message/ });
  await button.click();
  await expect(button).toHaveCount(0);
  return target;
}

test("expired and explicitly closed requests leave the open queue", async ({ page }) => {
  await withWorkspace(page, async ({ pool, staff }) => {
    const expired = await makePending(page);
    await pool.query(`UPDATE desk_staff_handoffs
      SET requested_at = now() - interval '2 days', expires_at = now() - interval '1 day' WHERE exchange_id = $1`, [expired.exchangeId]);
    await page.getByRole("button", { name: "Refresh request status" }).click();
    await expect(page.getByText(/This staff request expired/)).toBeVisible();
    const closed = await makePending(page);
    await signIn(staff, "staff");
    expect((await staff.request.post(profileApi(staff, `/api/reviews/${expired.exchangeId}/reply`), { data: { reply: "follow_up" } })).status()).toBe(409);
    const wrongReplay = await staff.request.post(profileApi(staff, `/api/reviews/${closed.exchangeId}/disposition`), {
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
    expect((await staff.request.post(profileApi(staff, `/api/reviews/${closed.exchangeId}/reply`), { data: { reply: "follow_up" } })).status()).toBe(409);
    await page.reload();
    await expect(page.getByText("Staff closed this request.")).toBeVisible();
    await expect(page.getByText(/This staff request expired/)).toBeVisible();
  });
});

async function withUnavailableServer(port: number, exercise: (origin: string) => Promise<void>) {
  const origin = `http://127.0.0.1:${String(port)}`;
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", String(port)], {
    env: {
      ...process.env,
      DATABASE_URL: process.env.TEST_DATABASE_URL,
      DESK_STAFF_AVAILABILITY: "unavailable",
      DESK_LOCAL_DEMO_SECRET: browserDemoSecret,
      DESK_LOCAL_DEMO_PORT: String(port),
      DESK_LOCAL_DEMO_DIST_DIR: `.context/local-demo-test-next/restart-${String(port)}`,
      DESK_DEMO_CLOCK: browserDemoClock,
    },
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

test("a separate server restores accepted handoffs and gives direct contact when unavailable", async ({ page, isMobile }) => {
  await withWorkspace(page, async ({ pool }) => {
    const { path, exchangeId } = await makePending(page);
    await withUnavailableServer(isMobile ? 4183 : 4182, async origin => {
      await signIn(page, "parent", origin);
      await expect(page.getByRole("heading", { name: "Little Oaks office" })).toBeVisible();
      const restored = await page.request.get(profileApi(page, path));
      expect(restored.status()).toBe(200);
      expect(await restored.json()).toMatchObject({ turns: [{ role: "parent" }, { role: "assistant", handoff: "pending", exchangeId }] });
      const fresh = await sendParentMessage(page);
      await expect(page.getByText("The desk can’t take an in-chat request right now.")).toBeVisible();
      await expect(page.getByRole("link", { name: /Call the center office/ })).toBeVisible();
      await expect(page.getByRole("button", { name: /Ask the office|Leave a message/ })).toHaveCount(0);
      const denied = await page.request.post(profileApi(page, `${fresh.path}/handoff`), { data: { exchangeId: fresh.exchangeId } });
      expect(await denied.json()).toMatchObject({ turns: [{ role: "parent" }, { role: "assistant", handoff: "unavailable" }] });
      const count = await pool.query("SELECT 1 FROM desk_staff_handoffs WHERE exchange_id = $1", [fresh.exchangeId]);
      expect(count.rowCount).toBe(0);
    });
  });
});

test("parent availability follows the active staff app and permits a message while away", async ({ page }) => {
  await withWorkspace(page, async ({ staff, pool }) => {
    await staff.clock.install();
    await expect(page.getByText("Staff away", { exact: true })).toBeVisible();
    await signIn(staff, "staff");
    await expect(page.getByText("Staff online", { exact: true })).toBeVisible();
    await setStaffVisibility(staff, false);
    await expect(page.getByText("Staff away", { exact: true })).toBeVisible();
    await setStaffVisibility(staff, true);
    await expect(page.getByText("Staff online", { exact: true })).toBeVisible();
    await staff.getByLabel("Demo availability").selectOption("away");
    await expect(page.getByText("Staff away", { exact: true })).toBeVisible();
    const { exchangeId } = await sendParentMessage(page);
    await page.getByRole("button", { name: "Leave a message", exact: true }).click();
    await expect(page.getByText("The office has your message. We’ll reply here.")).toBeVisible();
    expect((await page.request.post(profileApi(page, "/api/office-presence"), { data: { mode: "online" } })).status()).toBe(401);
    await staff.getByLabel("Demo availability").selectOption("online");
    await setStaffVisibility(staff, false);
    await expect(page.getByText("Staff online", { exact: true })).toBeVisible();
    const pausedAt = await staff.evaluate(() => Date.now() + 60_000);
    await staff.clock.pauseAt(pausedAt);
    await setStaffVisibility(staff, true);
    const automatic = staff.waitForResponse(response => response.url().endsWith("/api/office-presence") &&
      response.request().method() === "POST" &&
      (response.request().postDataJSON() as { mode?: string }).mode === "automatic");
    await staff.getByLabel("Demo availability").selectOption("automatic");
    const restored = await automatic;
    expect(restored.status()).toBe(200);
    expect(await restored.json()).toEqual({ status: "online", mode: "automatic" });
    await expect(staff.getByText("Staff online", { exact: true })).toBeVisible();
    const expired = await pool.query(`UPDATE desk_staff_presence SET refreshed_at = clock_timestamp() - interval '1 minute'
      WHERE workspace_id = (SELECT workspace_id FROM desk_staff_handoffs WHERE exchange_id = $1)`, [exchangeId]);
    expect(expired.rowCount).toBe(1);
    expect(await (await page.request.get(profileApi(page, "/api/office-presence"))).json()).toEqual({ status: "away" });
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

const classroomRequests = [
  {
    name: "forgotten lunchbox",
    question: "I just found my son’s lunchbox in the car. Is there a backup lunch today, or do I need to come back before lunch?",
    fact: /\$6\.50 per meal.*Rice and Beans/,
    offer: /ask the office.*before lunch/,
    replyOption: "Backup lunch set aside",
    otherReply: "blanket_dropoff_confirmed",
    confirmation: "You don’t need to bring the lunchbox back.",
  },
  {
    name: "blanket before rest",
    question: "My daughter’s blanket is still by the front door. She uses it to settle down. What time does preschool rest start, and can I drop it off on my lunch break?",
    fact: /1:00 p\.m\. Pacific time.*small labeled blanket in a bag/,
    offer: /ask the office.*before rest/,
    replyOption: "Blanket drop-off confirmed",
    otherReply: "lunch_confirmed",
    confirmation: "I’ve let the teacher know to collect it before rest.",
  },
];

for (const scenario of classroomRequests) {
  test(`${scenario.name} gets a grounded answer and a time-sensitive handoff in the same exchange`, async ({ page }) => {
    await withWorkspace(page, async ({ pool, staff }) => {
      const session = await browserSession(pool, page, "parent");
      await publishBrowserEvidence(pool, session, Date.parse(browserDemoClock));
      await makePending(page);
      const { exchangeId } = await sendParentMessage(page, scenario.question);
      const thread = page.getByRole("log");
      await expect(thread.getByText(scenario.fact)).toBeVisible();
      await expect(thread.getByText(scenario.offer)).toBeVisible();
      await expect(page.getByText(/no confirmed chat reply time/)).toBeVisible();
      await expect(page.getByRole("link", { name: /Call the center office/ })).toBeVisible();
      await expect(thread.getByText(scenario.confirmation, { exact: false })).toHaveCount(0);
      const query = "SELECT 1 FROM desk_staff_handoffs WHERE exchange_id = $1";
      expect((await pool.query(query, [exchangeId])).rowCount).toBe(0);
      await page.getByRole("button", { name: "Leave a message" }).click();
      await expect(thread.getByText(/The office has your time-sensitive message/)).toBeVisible();
      expect((await pool.query(query, [exchangeId])).rowCount).toBe(1);

      await signIn(staff, "staff");
      if (await staff.getByRole("button", { name: "Back to cases" }).isVisible()) {
        await staff.getByRole("button", { name: "Back to cases" }).click();
      }
      await expect(staff.locator(".desk-row").first()).toContainText("Time-sensitive family request");
      await staff.getByRole("button", { name: /Time-sensitive family request/ }).click();
      await expect(staff.getByRole("heading", { name: scenario.question })).toBeVisible();
      expect((await staff.request.post(profileApi(staff, `/api/reviews/${exchangeId}/reply`), { data: { reply: scenario.otherReply } })).status()).toBe(409);
      await staff.getByLabel("Reply in this conversation").selectOption({ label: scenario.replyOption });
      await expect(staff.getByText("Send this confirmation after checking with the classroom.")).toBeVisible();
      await staff.getByRole("button", { name: "Send staff reply" }).click();
      await expect(thread.locator(".staff")).toContainText("Little Oaks staff", { timeout: 9000 });
      await expect(thread.locator(".staff")).toContainText(scenario.confirmation);
      await page.reload();
      await expect(thread.getByText("Staff replied. This request is complete.")).toBeVisible();
    });
  });
}
