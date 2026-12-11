import { expect, test } from "@playwright/test";
import type { ParentAnswer, Conversation } from "../../src/contracts/api.ts";

const conversationId = "24ea350e-c1e9-4cf0-a144-dc11da09629a";
const bookingId = "c8b2dd81-775b-43c3-884d-c4071f0a76d1";
function conversation(question: string, response: ParentAnswer, exchangeId = conversationId): Conversation {
  return { conversationId, turns: [{ role: "parent", exchangeId, message: question }, { role: "assistant", exchangeId, response }], latestResponse: response };
}

test("restores a pending request before sending and displays a simulated receipt", async ({ page }) => {
  let restoreAvailable = false;
  let releaseReply: () => void = () => { throw new Error("Reply gate was not initialized"); };
  const replyGate = new Promise<void>(resolve => { releaseReply = resolve; });
  const pending = conversation("Could staff review my request?", {
    outcome: "staff_review_pending",
    message: "I’ve sent your request for review.", pendingActionId: conversationId,
  });
  await page.route("**/api/demo/profile", route => route.fulfill({ json: { role: "parent" } }));
  await page.route(`**/api/conversations/${conversationId}`, route => restoreAvailable
    ? route.fulfill({ json: pending })
    : route.fulfill({ status: 503 }));
  await page.route("**/api/chat", async route => {
    expect(route.request().postDataJSON()).toEqual({ conversationId, message: "What about my tour?" });
    const booked = conversation("What about my tour?", {
      outcome: "action_completed", message: "Your tour is booked.",
      receipt: { slotId: conversationId, bookingId, startsAt: "2027-11-15T18:00:00Z", timeZone: "America/Los_Angeles" },
    }, bookingId);
    await replyGate;
    await route.fulfill({ json: { ...booked, turns: [...booked.turns] } });
  });
  await page.addInitScript(id => { sessionStorage.setItem("desk.conversation", id); }, conversationId);
  await page.goto("/demo/parent");
  await expect(page.getByRole("alert").filter({ hasText: "The saved conversation is unavailable." })).toHaveText("The saved conversation is unavailable.");
  await page.getByLabel("Your question").fill("What about my tour?");
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
  restoreAvailable = true;
  await page.getByRole("button", { name: "Retry loading conversation" }).click();
  await expect(page.getByText("Waiting for staff review")).toBeVisible();
  const refreshed = page.waitForResponse(response => response.url().endsWith(`/api/conversations/${conversationId}`));
  await page.getByRole("button", { name: "Refresh request status" }).click();
  expect((await refreshed).status()).toBe(200);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("button", { name: "Refresh request status" })).toBeDisabled();
  releaseReply();
  await expect(page.getByText("Simulated tour booking")).toBeVisible();
  await expect(page.getByText(/November 15, 2027.*10:00 AM/)).toBeVisible();
  await expect(page.getByText(bookingId, { exact: true })).toBeVisible();
  await expect(page.getByText("Waiting for staff review")).toHaveCount(0);
});
