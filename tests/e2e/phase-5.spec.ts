import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { provisionWorkspace } from "../../src/adapters/demo-workspaces.ts";

async function signIn(page: Page, code: string) {
  await page.goto("/");
  await page.getByLabel("Demo access code").fill(code);
  await page.getByRole("button", { name: "Open workspace" }).click();
}

async function choose(page: Page, group: string, record: RegExp) {
  await page.getByLabel("Category").selectOption(group);
  await page.getByRole("button", { name: record }).click();
  await page.getByRole("heading", { name: "Edit and publish" }).waitFor();
}

async function publish(page: Page, version: number) {
  await page.getByRole("button", { name: "Preview changes" }).click();
  const preview = page.getByRole("region", { name: "Publication preview" });
  await expect(preview).toBeVisible();
  const saved = page.waitForResponse(response => response.request().method() === "POST" && response.url().includes("/api/knowledge/records/"));
  await preview.getByRole("button", { name: `Publish version ${String(version)}` }).click();
  expect((await saved).status()).toBe(200);
  await expect(page.getByText(`Published version ${String(version)}.`, { exact: true })).toBeVisible();
}

async function updateHandbook(page: Page) {
  await page.getByLabel("Category").selectOption("handbook");
  await expect(page.locator(".knowledge-list button")).toHaveCount(7);
  await choose(page, "handbook", /Learning, routines, and transitions/);
  await page.getByRole("textbox", { name: "Content", exact: true }).fill("Children should bring labeled rain boots.");
  await publish(page, 3);
  const previous = page.locator("details").filter({ has: page.locator("summary").filter({ hasText: /^Version 2 · Effective/ }) });
  await previous.locator("summary").click();
  await expect(previous.getByText(/Children learn by playing/)).toBeVisible();
  await expect(page.getByText(/Published by staff/)).toHaveCount(1);
  await page.getByRole("button", { name: "Browse catalog" }).click();
}

async function updateOperational(page: Page) {
  await choose(page, "calendar", /2027 calendar · 2027-11-11/);
  await page.getByLabel("Closure reason").fill("Staff training");
  await publish(page, 2);
  await page.getByRole("button", { name: "Browse catalog" }).click();

  await choose(page, "tuition", /Infant tuition/);
  await page.getByLabel("Monthly rate (USD)").fill("1900.25");
  await publish(page, 3);
  await page.getByRole("button", { name: "Browse catalog" }).click();

  await choose(page, "menu", /daily menu · 2027-11-10/);
  await page.getByLabel("Menu items (one per line)").fill("Rice\nLentils");
  await publish(page, 2);
  await page.getByRole("button", { name: "Browse catalog" }).click();

  await choose(page, "tour_slot", /10 a.m. tour · 2027-11-15/);
  await page.getByLabel("Tour starts at (UTC)").fill("2027-11-15T19:00");
  await publish(page, 2);
}

test("staff browse, edit and publish every operational record type and retain handbook history", async ({ page, browser }) => {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("Phase 5 browser tests require TEST_DATABASE_URL");
  const pool = new pg.Pool({ connectionString: url });
  const parent = await browser.newPage();
  try {
    const workspace = await provisionWorkspace(pool);
    await signIn(page, workspace.staff);
    await page.getByRole("button", { name: "Knowledge", exact: true }).click();
    await updateHandbook(page);
    await updateOperational(page);
    await signIn(parent, workspace.parent);
    await expect(parent.getByRole("heading", { name: "Chat with the front desk" })).toBeVisible();
    expect((await parent.request.get("/api/knowledge")).status()).toBe(401);
    await parent.getByLabel("Your question").fill("How much is infant tuition on 2027-11-10?");
    await parent.getByRole("button", { name: "Send" }).click();
    await expect(parent.getByText("Published infant tuition is $1,900.25 per month.")).toBeVisible();
  } finally {
    await Promise.all([pool.end(), parent.close()]);
  }
});
