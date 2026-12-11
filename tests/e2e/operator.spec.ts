import { expect, test, type Page } from "@playwright/test";

const reviewId = "30999131-f739-44b2-8a32-78004124621c";
const traceId = "ca834fb6-2e21-4025-9c73-9be40f758578";
const source = {
  recordId: "e87a87db-077c-42a9-bb01-314792b90244", type: "policy", title: "Regular weekday hours",
  version: 2, effectiveFrom: "2027-01-01", effectiveUntil: null,
};

async function stubStaffWorkspace(page: Page) {
  await page.route("**/api/demo/profile", route => route.fulfill({ json: { role: "staff" } }));
  await page.route("**/api/demo/hours", route => route.fulfill({ json: { body: "08:00–17:00", source } }));
  await page.route("**/api/traces", route => route.fulfill({ json: [] }));
}

test("staff see observed and seeded activity and dismiss a review", async ({ page }) => {
  await stubStaffWorkspace(page);
  let status = "pending";
  await page.route("**/api/metrics", route => route.fulfill({ json: {
    pendingReviews: Number(status === "pending"), openGaps: Number(status === "pending"),
    events: [
      { topic: "hours", outcome: "answered", count: 4, origin: "observed" },
      { topic: "hours", outcome: "answered", count: 2, origin: "demo_seed" },
    ],
  } }));
  await page.route("**/api/reviews?**", route => route.fulfill({ json: {
    items: [{ id: reviewId, traceId, reason: "missing_policy", sources: [source], status, createdAt: "2027-11-10T18:00:00Z" }],
    nextCursor: null,
  } }));
  await page.route(`**/api/reviews/${reviewId}`, route => route.fulfill({ json: {
    item: { id: reviewId, traceId, reason: "missing_policy", sources: [source], status, createdAt: "2027-11-10T18:00:00Z" },
    trace: {
      id: traceId, modelVersion: "fixture", promptVersion: "fixture", graphVersion: "fixture",
      response: { sources: [source], risk: "routine", intent: "hours", message: "Please try again.", outcome: "failed", reasonCode: "missing_policy" },
      tools: [], guardrails: [], latencyMs: 10, tokenUsage: null,
    },
    conversation: { conversationId: reviewId, turns: [], latestResponse: null }, approval: null, canReply: false,
  } }));
  await page.route(`**/api/reviews/${reviewId}/disposition`, async route => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toEqual({ status: "dismissed" });
    status = "dismissed";
    await route.fulfill({ json: { status } });
  });
  await page.goto("/demo/staff");
  await page.locator(".desk-activity > summary").click();
  await expect(page.getByText("Pending reviews: 1")).toBeVisible();
  await expect(page.getByRole("region", { name: "Observed activity" }).getByText(/hours · Answered · 4/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Demo seed activity" }).getByText(/hours · Answered · 2/)).toBeVisible();
  await page.getByText("Missing policy · Pending").click();
  await page.getByText("Evidence and execution").click();
  await expect(page.getByText("Regular weekday hours · Version 2 · Effective 2027-01-01")).toBeVisible();
  await page.getByRole("button", { name: "Dismiss", exact: true }).click();
  await expect(page.getByText("Missing policy · Dismissed")).toBeAttached();
  if (await page.getByRole("button", { name: "Back to cases" }).isVisible()) {
    await page.getByRole("button", { name: "Back to cases" }).click();
  }
  await expect(page.getByText("Pending reviews: 0")).toBeVisible();
  await expect(page.getByRole("button", { name: "Dismiss", exact: true })).toHaveCount(0);
});

test("staff can retry a failed inbox request", async ({ page }) => {
  await stubStaffWorkspace(page);
  await page.route("**/api/metrics", route => route.fulfill({ json: { pendingReviews: 0, openGaps: 0, events: [] } }));
  let calls = 0;
  await page.route("**/api/reviews?**", route => {
    calls++;
    return calls === 1 ? route.fulfill({ status: 503 }) : route.fulfill({ json: { items: [], nextCursor: null } });
  });
  await page.goto("/demo/staff");
  await expect(page.getByText("The review inbox is unavailable.")).toBeVisible();
  await page.getByRole("button", { name: "Refresh reviews" }).click();
  await expect(page.getByText("There are no reviews in this workspace.")).toBeVisible();
});
