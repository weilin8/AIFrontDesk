import { expect, test, type Page } from "@playwright/test";
import { conversationResponse } from "../../src/contracts/api.ts";
import { traceResponse } from "../../src/contracts/operator.ts";
import { profileApi, signIn } from "../support/browser-profiles.ts";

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
  const neighborContext = await browser.newContext();
  try {
    await signIn(page, "parent");
    const firstResponse = page.waitForResponse(response => response.url().endsWith("/api/chat"));
    await ask(page, "What are your weekday hours?");
    await expect(page.getByText(/7:30 a.m. to 5:30 p.m./)).toBeVisible();
    const original = conversationResponse.parse(await (await firstResponse).json());
    await expect(page.getByText("Source details")).toHaveCount(0);
    const staff = await page.context().newPage();
    await signIn(staff, "staff");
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
    const traces = traceResponse.array().parse(await (await staff.request.get(profileApi(staff, "/api/traces"))).json());
    expect(traces.map(trace => trace.response.sources[0]?.version)).toEqual([2, 1]);
    await page.reload();
    await expect(page.getByText(/7:30 a.m. to 5:30 p.m./)).toBeVisible();
    await expect(page.getByText(/8:00 a.m. to 5:00 p.m./)).toBeVisible();
    const other = await neighborContext.newPage();
    await signIn(other, "parent");
    await expect(other.getByRole("heading", { name: "Little Oaks office" })).toBeVisible();
    expect((await other.request.get(profileApi(other, `/api/conversations/${original.conversationId}`))).status()).toBe(404);
    expect((await other.request.post(profileApi(other, "/api/demo/reset"))).status()).toBe(401);
    await staff.getByRole("button", { name: "Responses" }).click();
    await compareResponseEvidence(staff);
    await staff.getByText("Demo workspace settings").click();
    await staff.getByRole("button", { name: "Reset workspace", exact: true }).click();
    await staff.getByRole("button", { name: "Confirm reset" }).click();
    await staff.getByRole("button", { name: "Knowledge", exact: true }).click();
    await staff.getByRole("button", { name: "Regular weekday hours", exact: true }).click();
    await expect(staff.getByText(/Published version 1/)).toBeVisible();
    expect((await page.request.get(profileApi(page, `/api/conversations/${original.conversationId}`))).status()).toBe(404);
    await ask(other, "What are your weekday hours?");
    await expect(other.getByText(/7:30 a.m. to 5:30 p.m./)).toBeVisible();
  } finally {
    await neighborContext.close();
  }
});

test("staff triages an unsupported question in the actual workspace inbox", async ({ page }) => {
  await signIn(page, "parent");
  await ask(page, "What is the weather tomorrow?");
  await expect(page.getByText(/I could not verify that from current published records/)).toBeVisible();
  const denied = await page.request.get(profileApi(page, "/api/reviews"));
  expect(denied.status()).toBe(401);

  const staff = await page.context().newPage();
  await signIn(staff, "staff");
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
});
