import { expect, test } from "@playwright/test";
import { exerciseProfileHandoff } from "../support/profile-handoff.ts";
import { localDemoOrigin as local } from "../support/browser-profiles.ts";

test("two profile windows keep their roles and share a synthetic conversation", async ({ page, browser }) => {
  await page.goto(local);
  await expect(page.getByRole("link", { name: "Parent · Maya Chen (Leo’s mom)" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Staff · Nora" })).toBeVisible();
  await expect(page.getByLabel("Demo access code")).toHaveCount(0);

  await exerciseProfileHandoff(page, browser, local);
});

test("unconfigured hosting is unavailable and the old session endpoint is gone", async ({ page, request }) => {
  const unconfiguredOrigin = "http://127.0.0.1:4180";
  await page.goto(unconfiguredOrigin);
  await expect(page.locator("main").getByRole("alert")).toHaveText("The Little Oaks demo is unavailable.");
  await expect(page.getByRole("link", { name: "Staff · Nora" })).toHaveCount(0);
  const unconfigured = await request.post(`${unconfiguredOrigin}/demo/staff/api/demo/profile`, { data: { role: "staff" } });
  expect(unconfigured.status()).toBe(503);
  expect(unconfigured.headers()["set-cookie"]).toBeUndefined();
  for (const base of [unconfiguredOrigin, local, `${local}/demo/staff`]) {
    const retired = await request.post(`${base}/api/demo/session`, { data: { accessCode: "retired" } });
    expect(retired.status()).toBe(404);
    expect(retired.headers()["set-cookie"]).toBeUndefined();
  }
  const direct = await request.post(`${local}/api/demo/profile`, {
    headers: { origin: local, "x-desk-demo-profile": "staff" }, data: { role: "staff" },
  });
  expect(direct.status()).toBe(404);
});

for (const host of ["desk-preview.vercel.app", "demo.desk.test"]) {
  test(`the public Preview picker renders at ${host}`, async ({ page, request }) => {
    await page.route(`https://${host}/`, async route => {
      const response = await request.get("http://127.0.0.1:4185/", { headers: { host } });
      await route.fulfill({ status: response.status(), contentType: "text/html", body: await response.text() });
    });
    await page.route(`https://${host}/_next/**`, route => route.abort());
    await page.goto(`https://${host}/`);
    await expect(page.getByRole("link", { name: "Parent · Maya Chen (Leo’s mom)", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Staff · Nora", exact: true })).toBeVisible();
    await expect(page.getByLabel("Demo access code")).toHaveCount(0);
  });
}
