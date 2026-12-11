import { expect, test } from "@playwright/test";
import { conversationResponse } from "../../src/contracts/api.ts";

const local = "http://127.0.0.1:4184";

test("two profile windows keep their roles and share a synthetic conversation", async ({ page, context, browser }) => {
  await page.goto(local);
  await expect(page.getByRole("link", { name: "Parent · Maya Chen (Leo’s mom)" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Staff · Nora" })).toBeVisible();
  await expect(page.getByLabel("Demo access code")).toHaveCount(0);

  const staff = await context.newPage();
  await Promise.all([page.goto(`${local}/demo/parent`), staff.goto(`${local}/demo/staff`)]);
  await expect(page.getByRole("heading", { name: "Little Oaks office" })).toBeVisible();
  await expect(staff.getByRole("heading", { name: "Needs attention" })).toBeVisible();

  const sent = await page.request.post(`${local}/demo/parent/api/chat`, { data: { message: "Can I talk to a staff member?" } });
  expect(sent.ok()).toBe(true);
  const { conversationId, turns } = conversationResponse.parse(await sent.json());
  const exchange = turns.findLast(item => item.role === "assistant");
  if (!exchange) throw new Error("Expected a saved assistant exchange");
  const handoff = await page.request.post(`${local}/demo/parent/api/conversations/${conversationId}/handoff`, { data: { exchangeId: exchange.exchangeId } });
  expect(handoff.ok()).toBe(true);
  const replyPath = `/api/reviews/${exchange.exchangeId}/reply`;
  const reply = { message: "I checked with the classroom. You can drop off the blanket at noon." };
  expect((await page.request.post(`${local}/demo/parent${replyPath}`, { data: reply })).status()).toBe(401);
  expect((await staff.request.post(`${local}/demo/staff${replyPath}`, { data: reply })).ok()).toBe(true);

  await Promise.all([page.reload(), staff.reload()]);
  await expect(page.getByRole("heading", { name: "Little Oaks office" })).toBeVisible();
  await expect(staff.getByRole("heading", { name: "Needs attention" })).toBeVisible();
  const thread = await page.request.get(`${local}/demo/parent/api/conversations/${conversationId}`);
  expect(conversationResponse.parse(await thread.json()).turns).toContainEqual(expect.objectContaining({
    role: "staff", author: "Little Oaks staff", message: reply.message,
  }));

  const neighbor = await browser.newPage();
  try {
    await neighbor.goto(`${local}/demo/staff`);
    await expect(neighbor.getByRole("heading", { name: "Needs attention" })).toBeVisible();
    expect((await neighbor.request.post(`${local}/demo/staff${replyPath}`, { data: reply })).status()).toBe(404);
  } finally {
    await neighbor.close();
  }
});

test("standard deployments keep access-code sign-in and reject incoming profile headers", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByLabel("Demo access code")).toBeVisible();
  expect((await request.get("/demo/staff")).status()).toBe(404);
  const direct = await request.post(`${local}/api/demo/profile`, {
    headers: { origin: local, "x-desk-demo-profile": "staff" }, data: { role: "staff" },
  });
  expect(direct.status()).toBe(404);
});
