import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { provisionWorkspace } from "../../src/adapters/demo-workspaces.ts";

async function signIn(page: Page, code: string) {
  await page.goto("/");
  await page.getByLabel("Demo access code").fill(code);
  await page.getByRole("button", { name: "Open workspace" }).click();
}

async function ask(page: Page, question: string) {
  await page.getByLabel("Your question").fill(question);
  await page.getByRole("button", { name: "Send" }).click();
}

test("parent sees current hours and preserves original evidence after staff publish", async ({ page, browser }) => {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("Phase 1 browser tests require TEST_DATABASE_URL");
  const pool = new pg.Pool({ connectionString: url });
  const staffContext = await browser.newContext();
  const neighborContext = await browser.newContext();
  try {
    const workspace = await provisionWorkspace(pool);
    const neighbor = await provisionWorkspace(pool);
    await signIn(page, workspace.parent);
    const firstResponse = page.waitForResponse(response => response.url().endsWith("/api/chat"));
    await ask(page, "What are your weekday hours?");
    await expect(page.getByText(/7:30 a.m. to 5:30 p.m./)).toBeVisible();
    const original = await (await firstResponse).json() as { conversationId: string };
    await page.getByText("Source details").click();
    await expect(page.getByText(/Version 1 · Effective/)).toBeVisible();
    const staff = await staffContext.newPage();
    await signIn(staff, workspace.staff);
    await staff.getByLabel("Opens at").fill("08:00");
    await staff.getByLabel("Closes at").fill("17:00");
    await staff.getByRole("button", { name: "Publish hours" }).click();
    await expect(staff.getByText(/Published version 2/)).toBeVisible();
    await ask(page, "When do you open and close on weekdays?");
    await expect(page.getByText(/8:00 a.m. to 5:00 p.m./)).toBeVisible();
    await page.getByText("Source details").last().click();
    await expect(page.getByText(/Version 2 · Effective/)).toBeVisible();
    await expect(page.getByText(/Version 1 · Effective/)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/7:30 a.m. to 5:30 p.m./)).toBeVisible();
    await expect(page.getByText(/8:00 a.m. to 5:00 p.m./)).toBeVisible();
    const other = await neighborContext.newPage();
    await signIn(other, neighbor.parent);
    await expect(other.getByRole("heading", { name: "Ask about weekday hours" })).toBeVisible();
    expect((await other.request.get(`/api/conversations/${original.conversationId}`)).status()).toBe(404);
    expect((await other.request.post("/api/demo/reset")).status()).toBe(401);
    await staff.getByRole("button", { name: "Refresh traces" }).click();
    await expect(staff.getByText("answered · published_policy", { exact: true })).toHaveCount(2);
    await staff.getByRole("button", { name: "Reset workspace", exact: true }).click();
    await staff.getByRole("button", { name: "Confirm reset" }).click();
    await expect(staff.getByText(/Published version 1/)).toBeVisible();
    expect((await page.request.get(`/api/conversations/${original.conversationId}`)).status()).toBe(404);
    await ask(other, "What are your weekday hours?");
    await expect(other.getByText(/7:30 a.m. to 5:30 p.m./)).toBeVisible();
  } finally {
    await Promise.all([pool.end(), staffContext.close(), neighborContext.close()]);
  }
});
