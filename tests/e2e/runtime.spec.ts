import { expect, test } from "@playwright/test";

test("the production build serves the demo entry and Node health route", async ({ page, request }) => {
  await page.goto("http://127.0.0.1:4180/");
  await expect(page.getByRole("heading", { name: "AI Front Desk" })).toBeVisible();
  await expect(page.getByText("Little Oaks Preschool", { exact: false })).toBeVisible();
  const health = await request.get("http://127.0.0.1:4180/api/health");
  expect(health.status()).toBe(200);
  expect(health.headers()["cache-control"]).toBe("no-store");
  expect(await health.json()).toEqual({ status: "ok" });
});
