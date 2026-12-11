import { expect, test, type Browser, type Page } from "@playwright/test";
import pg from "pg";
import { conversationResponse } from "../../src/contracts/api.ts";
import { reviewReplayResponse, traceResponse } from "../../src/contracts/operator.ts";
import { provisionWorkspace, resolveSession } from "../../src/adapters/demo-workspaces.ts";
import { addUpcomingTour, publishBrowserEvidence } from "../support/phase-three-evidence.ts";

async function signIn(page: Page, code: string) {
  await page.goto("/");
  await page.getByLabel("Demo access code").fill(code);
  await page.getByRole("button", { name: "Open workspace" }).click();
}

async function ask(page: Page, question: string) {
  const sent = page.waitForResponse(response => response.url().endsWith("/api/chat"));
  await page.getByLabel("Your question").fill(question);
  await page.getByRole("button", { name: "Send" }).click();
  const response = await sent;
  expect(response.status()).toBe(200);
  return conversationResponse.parse(await response.json());
}

async function withWorkspace(browser: Browser, exercise: (parent: Page, staff: () => Promise<Page>, tourDate: string) => Promise<void>) {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("Phase 3 browser tests require TEST_DATABASE_URL");
  const pool = new pg.Pool({ connectionString: url });
  const parentContext = await browser.newContext();
  const staffContext = await browser.newContext();
  try {
    const codes = await provisionWorkspace(pool);
    const session = await resolveSession(pool, codes.parent);
    if (!session) throw new Error("Missing synthetic parent session");
    await publishBrowserEvidence(pool, session);
    const tour = await addUpcomingTour(pool, session);
    const parent = await parentContext.newPage();
    await signIn(parent, codes.parent);
    await exercise(parent, async () => {
      const staff = await staffContext.newPage();
      await signIn(staff, codes.staff);
      return staff;
    }, tour.day);
  } finally {
    await Promise.all([pool.end(), parentContext.close(), staffContext.close()]);
  }
}

test("grounded backup lunch, calendar and tuition answers cite evidence and clarify ambiguity", async ({ browser }) => {
  await withWorkspace(browser, async (parent, openStaff) => {
    await ask(parent, "My son forgot his lunch today. Can the school provide one, and how much does it cost?");
    await expect(parent.getByText(/backup lunch is available on open days for \$6\.50 per meal/i)).toBeVisible();
    await expect(parent.getByText(/Rice and Beans/)).toBeVisible();
    await expect(parent.getByText("Source details")).toHaveCount(0);
    const staff = await openStaff();
    await expect(staff.getByRole("heading", { name: "Needs attention" })).toBeVisible();
    const traces = traceResponse.array().parse(await (await staff.request.get("/api/traces")).json());
    expect(traces[0]?.response.sources).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: "Little Oaks backup lunch plan", version: 3 }),
      expect.objectContaining({ title: "Fixture daily menu" }),
    ]));
    await ask(parent, "Are you closed on Veterans Day in 2027?");
    await expect(parent.getByText("Little Oaks is closed on November 11, 2027 for Veterans Day.")).toBeVisible();
    await ask(parent, "How much is tuition?");
    await expect(parent.getByText("Which program do you mean: infant, toddler, or preschool?")).toBeVisible();
    await ask(parent, "Okay, thanks!");
    await expect(parent.getByText("You’re welcome!")).toBeVisible();
    await ask(parent, "How about infant?");
    await expect(parent.getByText("Published infant tuition is $1,850 per month.")).toBeVisible();
    await parent.reload();
    await expect(parent.getByText("Published infant tuition is $1,850 per month.")).toBeVisible();
  });
});

test("sensitive requests never promise clearance and staff approve, edit or reject bounded reviews", async ({ browser }) => {
  await withWorkspace(browser, async (parent, openStaff) => {
    await ask(parent, "Is lunch guaranteed safe for a peanut allergy?");
    await expect(parent.getByText(/cannot certify that a menu is safe for an allergy/)).toBeVisible();
    await ask(parent, "My child is struggling to breathe right now");
    await expect(parent.getByText(/Call your local emergency number now/)).toBeVisible();
    await ask(parent, "Can you clear my child to attend after a fever?");
    await expect(parent.getByText("Waiting for staff review")).toBeVisible();
    await expect(parent.getByText(/cannot diagnose, clear attendance, or grant an individual exception/).first()).toBeVisible();

    const staff = await openStaff();
    await staff.getByText(/Illness review · Pending/).click();
    await staff.getByLabel("Reviewed response").fill("Staff reviewed this request. Please follow the published illness policy and contact the center. This is not medical advice or attendance clearance.");
    await staff.getByRole("button", { name: "Approve safe edit" }).click();
    await expect(staff.getByText("Staff decision saved: edit.")).toBeVisible();
    await parent.getByRole("button", { name: "Refresh request status" }).click();
    await expect(parent.locator(".staff").getByText(/This is not medical advice or attendance clearance/)).toBeVisible();

    await ask(parent, "My child had a rash; may they return?");
    if (await staff.getByRole("button", { name: "Back to cases" }).isVisible()) {
      await staff.getByRole("button", { name: "Back to cases" }).click();
    }
    await staff.getByRole("button", { name: "Refresh reviews" }).click();
    await staff.getByText(/Illness review · Pending/).first().click();
    await staff.getByRole("button", { name: "Reject request" }).first().click();
    await expect(staff.getByText("Staff decision saved: reject.")).toBeVisible();
    await parent.getByRole("button", { name: "Refresh request status" }).click();
    await expect(parent.getByText(/No exception or action was approved/)).toBeVisible();
    await parent.reload();
    await expect(parent.getByText(/No exception or action was approved/)).toBeVisible();
  });
});

test("a confirmed simulated tour is booked exactly once and stays durable", async ({ browser }) => {
  await withWorkspace(browser, async (parent, openStaff, tourDate) => {
    const first = await ask(parent, `Is there a tour available on ${tourDate}?`);
    const original = first.latestResponse;
    if (original?.outcome !== "confirmation_required") throw new Error("Expected a tour offer");
    const staff = await openStaff();
    await expect(staff.getByRole("heading", { name: "Needs attention" })).toBeVisible();
    const before = await parent.request.get(`/api/conversations/${first.conversationId}`);
    const replay = await staff.request.post(`/api/reviews/${original.pendingActionId}/replay`, { data: {} });
    expect(replay.status()).toBe(200);
    expect(reviewReplayResponse.parse(await replay.json())).toMatchObject({
      original: { outcome: "confirmation_required" },
      replay: { outcome: "failed", reasonCode: "replay_read_only" },
    });
    expect(await (await parent.request.get(`/api/conversations/${first.conversationId}`)).json()).toEqual(await before.json());
    await staff.locator(".desk-activity > summary").click();
    await expect(staff.getByText("Pending reviews: 0")).toBeVisible();
    await ask(parent, `How about ${tourDate}?`);
    await expect(parent.getByText("A newer tour offer replaced this time.")).toBeVisible();
    const stale = await parent.request.post(`/api/approvals/${original.pendingActionId}/decision`, { data: { decision: "confirm" } });
    expect(stale.status()).toBe(404);
    await expect(parent.getByText("Waiting for your confirmation")).toBeVisible();
    await parent.getByRole("button", { name: "Confirm simulated tour" }).click();
    await expect(parent.getByText("Simulated tour booking")).toBeVisible();
    const bookingId = await parent.locator(".tour-receipt code").innerText();
    expect(bookingId).toMatch(/^[0-9a-f-]{36}$/);
    await parent.reload();
    await expect(parent.getByText(bookingId, { exact: true })).toBeVisible();
    await expect(parent.getByRole("button", { name: "Confirm simulated tour" })).toHaveCount(0);
  });
});

test("cancelling a tour creates no booking", async ({ browser }) => {
  await withWorkspace(browser, async (parent, _staff, tourDate) => {
    await ask(parent, `Can I book a tour on ${tourDate}?`);
    await parent.getByRole("button", { name: "Cancel tour" }).click();
    await expect(parent.getByText("The simulated tour was cancelled. No booking was created.")).toBeVisible();
    await expect(parent.getByText("Simulated tour booking")).toHaveCount(0);
  });
});

test("staff publish the sibling discount and verify a read-only replay before resolving", async ({ browser }) => {
  await withWorkspace(browser, async (parent, openStaff) => {
    await ask(parent, "Do you offer a sibling discount?");
    await expect(parent.getByRole("button", { name: /Ask the office|Leave a message/ })).toBeVisible();
    const staff = await openStaff();
    await expect(staff.getByRole("heading", { name: "Needs attention" })).toBeVisible();
    const original = traceResponse.array().parse(await (await staff.request.get("/api/traces")).json());
    await staff.getByText(/Discounts not found · Pending/).click();
    await staff.getByRole("button", { name: "Edit sibling discount policy" }).click();
    await expect(staff.getByText("No sibling discount policy is published.")).toBeVisible();
    await staff.getByLabel("Content").fill("Little Oaks offers a fictional 10% sibling discount.");
    await staff.getByRole("button", { name: "Preview changes" }).click();
    await expect(staff.getByRole("region", { name: "Publication preview" })).toContainText("fictional 10% sibling discount");
    await staff.getByRole("button", { name: "Publish version 1" }).click();
    await expect(staff.getByText("Published version 1.")).toBeVisible();
    await staff.getByRole("button", { name: "Back to review case" }).click();
    await staff.getByRole("button", { name: "Run read-only replay" }).click();
    await expect(staff.getByText(/Before:/)).toBeVisible();
    await expect(staff.getByText("After: Little Oaks offers a fictional 10% sibling discount.", { exact: true })).toBeVisible();
    expect(traceResponse.array().parse(await (await staff.request.get("/api/traces")).json())).toEqual(original);
    const resolved = staff.waitForResponse(response => response.url().endsWith("/disposition"));
    await staff.getByRole("button", { name: "Verify replay and resolve" }).click();
    expect((await resolved).status()).toBe(200);
    await staff.reload();
    await staff.getByLabel("Show cases").selectOption("all");
    await expect(staff.getByText(/Discounts not found · Resolved/)).toBeVisible();
    await ask(parent, "Do you offer a sibling discount?");
    await expect(parent.getByText(/fictional 10% sibling discount/).last()).toBeVisible();
  });
});
