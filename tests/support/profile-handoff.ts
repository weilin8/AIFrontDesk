import { expect, type Browser, type Page } from "@playwright/test";
import { conversationResponse } from "../../src/contracts/api.ts";

export async function exerciseProfileHandoff(page: Page, browser: Browser, origin: string) {
  const staff = await page.context().newPage();
  await Promise.all([page.goto(`${origin}/demo/parent`), staff.goto(`${origin}/demo/staff`)]);
  await expect(page.getByRole("heading", { name: "Little Oaks office" })).toBeVisible();
  await expect(staff.getByRole("heading", { name: "Needs attention" })).toBeVisible();

  const sent = await page.request.post(`${origin}/demo/parent/api/chat`, { data: { message: "Can I talk to a staff member?" } });
  expect(sent.ok()).toBe(true);
  const { conversationId, turns } = conversationResponse.parse(await sent.json());
  const exchange = turns.findLast(item => item.role === "assistant");
  if (!exchange) throw new Error("Expected a saved assistant exchange");
  const handoff = await page.request.post(`${origin}/demo/parent/api/conversations/${conversationId}/handoff`, { data: { exchangeId: exchange.exchangeId } });
  expect(handoff.ok()).toBe(true);
  const replyPath = `/api/reviews/${exchange.exchangeId}/reply`;
  const reply = { message: "I checked with the classroom. You can drop off the blanket at noon." };
  expect((await page.request.post(`${origin}/demo/parent${replyPath}`, { data: reply })).status()).toBe(401);
  expect((await staff.request.post(`${origin}/demo/staff${replyPath}`, { data: reply })).ok()).toBe(true);

  await Promise.all([page.reload(), staff.reload()]);
  await expect(page.getByRole("heading", { name: "Little Oaks office" })).toBeVisible();
  await expect(staff.getByRole("heading", { name: "Needs attention" })).toBeVisible();
  const thread = await page.request.get(`${origin}/demo/parent/api/conversations/${conversationId}`);
  expect(conversationResponse.parse(await thread.json()).turns).toContainEqual(expect.objectContaining({
    role: "staff", author: "Little Oaks staff", message: reply.message,
  }));

  const neighbor = await browser.newPage();
  try {
    await neighbor.goto(`${origin}/demo/staff`);
    await expect(neighbor.getByRole("heading", { name: "Needs attention" })).toBeVisible();
    expect((await neighbor.request.post(`${origin}/demo/staff${replyPath}`, { data: reply })).status()).toBe(404);
  } finally {
    await neighbor.close();
  }
}
