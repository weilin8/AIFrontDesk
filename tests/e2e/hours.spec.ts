import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { conversationResponse } from "../../src/contracts/api.ts";
import { traceResponse } from "../../src/contracts/operator.ts";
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

async function compareResponseEvidence(staff: Page) {
  const evidence = staff.getByText("Original response and evidence", { exact: true });
  await staff.getByText("What are your weekday hours?", { exact: true }).click();
  await evidence.click();
  await expect(staff.getByText("Regular weekday hours · Version 1 · Effective 2000-01-01")).toBeVisible();
  if (await staff.getByRole("button", { name: "Back to responses" }).isVisible()) {
    await staff.getByRole("button", { name: "Back to responses" }).click();
  }
  await staff.locator(".desk-row").getByText("When do you open and close on weekdays?", { exact: true }).click();
  await evidence.click();
  await expect(staff.getByText(/Regular weekday hours · Version 2 · Effective/)).toBeVisible();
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
    const original = conversationResponse.parse(await (await firstResponse).json());
    await expect(page.getByText("Source details")).toHaveCount(0);
    const staff = await staffContext.newPage();
    await signIn(staff, workspace.staff);
    await staff.getByRole("button", { name: "Knowledge", exact: true }).click();
    await staff.getByRole("button", { name: "Regular weekday hours", exact: true }).click();
    await staff.getByLabel("Opens at").fill("08:00");
    await staff.getByLabel("Closes at").fill("17:00");
    await staff.getByRole("button", { name: "Preview changes" }).click();
    await staff.getByRole("button", { name: "Publish version 2" }).click();
    await expect(staff.getByText("Published version 2.")).toBeVisible();
    await ask(page, "When do you open and close on weekdays?");
    await expect(page.getByText(/8:00 a.m. to 5:00 p.m./)).toBeVisible();
    await expect(page.getByText("Source details")).toHaveCount(0);
    const traces = traceResponse.array().parse(await (await staff.request.get("/api/traces")).json());
    expect(traces.map(trace => trace.response.sources[0]?.version)).toEqual([2, 1]);
    await page.reload();
    await expect(page.getByText(/7:30 a.m. to 5:30 p.m./)).toBeVisible();
    await expect(page.getByText(/8:00 a.m. to 5:00 p.m./)).toBeVisible();
    const other = await neighborContext.newPage();
    await signIn(other, neighbor.parent);
    await expect(other.getByRole("heading", { name: "Little Oaks office" })).toBeVisible();
    expect((await other.request.get(`/api/conversations/${original.conversationId}`)).status()).toBe(404);
    expect((await other.request.post("/api/demo/reset")).status()).toBe(401);
    await staff.getByRole("button", { name: "Responses" }).click();
    await compareResponseEvidence(staff);
    await staff.getByText("Demo workspace settings").click();
    await staff.getByRole("button", { name: "Reset workspace", exact: true }).click();
    await staff.getByRole("button", { name: "Confirm reset" }).click();
    await staff.getByRole("button", { name: "Knowledge", exact: true }).click();
    await staff.getByRole("button", { name: "Regular weekday hours", exact: true }).click();
    await expect(staff.getByText(/Published version 1/)).toBeVisible();
    expect((await page.request.get(`/api/conversations/${original.conversationId}`)).status()).toBe(404);
    await ask(other, "What are your weekday hours?");
    await expect(other.getByText(/7:30 a.m. to 5:30 p.m./)).toBeVisible();
  } finally {
    await Promise.all([pool.end(), staffContext.close(), neighborContext.close()]);
  }
});

test("staff triages an unsupported question in the actual workspace inbox", async ({ page, browser }) => {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("Operator browser tests require TEST_DATABASE_URL");
  const pool = new pg.Pool({ connectionString: url });
  const staffContext = await browser.newContext();
  try {
    const workspace = await provisionWorkspace(pool);
    await signIn(page, workspace.parent);
    await ask(page, "What is the weather tomorrow?");
    await expect(page.getByText(/I could not verify that from current published records/)).toBeVisible();
    const denied = await page.request.get("/api/reviews");
    expect(denied.status()).toBe(401);

    const staff = await staffContext.newPage();
    await signIn(staff, workspace.staff);
    await staff.locator(".desk-activity > summary").click();
    await expect(staff.getByText("Pending reviews: 1")).toBeVisible();
    await expect(staff.getByText("unsupported · Failed · 1")).toBeVisible();
    await staff.getByText("Unsupported · Pending").click();
    await staff.getByRole("button", { name: "Dismiss", exact: true }).click();
    await expect(staff.getByText("Unsupported · Dismissed")).toBeAttached();
    if (await staff.getByRole("button", { name: "Back to cases" }).isVisible()) {
      await staff.getByRole("button", { name: "Back to cases" }).click();
    }
    await expect(staff.getByText("Pending reviews: 0")).toBeVisible();
    await staff.reload();
    await staff.getByLabel("Show cases").selectOption("all");
    await expect(staff.getByText("Unsupported · Dismissed")).toBeVisible();
    await staff.getByRole("button", { name: "Responses" }).click();
    await staff.getByRole("region", { name: "Responses", exact: true }).locator(".desk-row").getByText("What is the weather tomorrow?", { exact: true }).click();
    await staff.getByText("Original response and evidence", { exact: true }).click();
    await expect(staff.getByText("Failed · Unsupported")).toBeVisible();
  } finally {
    await Promise.all([pool.end(), staffContext.close()]);
  }
});
