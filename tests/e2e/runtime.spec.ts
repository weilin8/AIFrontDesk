import { expect, test } from "@playwright/test";

test("the production runtime serves the sign-in screen and Node health route", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "AI Front Desk" })).toBeVisible();
  await expect(page.getByText("Little Oaks Preschool", { exact: false })).toBeVisible();
  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  expect(health.headers()["cache-control"]).toBe("no-store");
  expect(await health.json()).toEqual({ status: "ok" });
});
