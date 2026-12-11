import { expect, test } from "vitest";
import { canAskStaff, explicitlyRequestsStaff, projectedHandoff, requestedStaffFollowUp, withStaffFollowUp } from "../../src/application/staff-handoff.ts";
import type { AgentAnswer } from "../../src/contracts/api.ts";

const now = new Date("2026-12-10T12:00:00Z");
const record = { expiresAt: new Date("2026-12-11T12:00:00Z"), repliedAt: null, closedAt: null, replyMessage: null };
const failed: AgentAnswer = { outcome: "failed", message: "I couldn't verify this.", reasonCode: "unsupported", sources: [], intent: "unsupported", risk: "routine" };

test("routine failures may offer staff contact while protected answers cannot", () => {
  expect(explicitlyRequestsStaff("Could I speak with a staff member?")).toBe(true);
  expect(explicitlyRequestsStaff("Can a staff member help?")).toBe(true);
  expect(explicitlyRequestsStaff("Does staff need me to bring lunch?")).toBe(false);
  expect(explicitlyRequestsStaff("can you get a staff for me")).toBe(true);
  expect(explicitlyRequestsStaff("Could you connect me with a staff member, please?")).toBe(true);
  expect(explicitlyRequestsStaff("Can you get a staff phone number for me?")).toBe(false);
  expect(canAskStaff(failed)).toBe(true);
  expect(canAskStaff({ ...failed, outcome: "urgent", risk: "urgent" })).toBe(false);
  expect(canAskStaff({ ...failed, risk: "sensitive" })).toBe(false);
  expect(canAskStaff({ ...failed, intent: "illness" })).toBe(false);
});

test("persisted handoff states take precedence over new offers and availability", () => {
  expect(projectedHandoff(failed, null, true, false, now)).toBe("offered");
  expect(projectedHandoff(failed, null, false, false, now)).toBe("unavailable");
  expect(projectedHandoff(failed, null, true, true, now)).toBeUndefined();
  expect(projectedHandoff({ ...failed, outcome: "urgent" }, null, true, false, now)).toBeUndefined();
  expect(projectedHandoff(failed, record, false, false, now)).toBe("pending");
  expect(projectedHandoff(failed, record, true, false, record.expiresAt)).toBe("expired");
  expect(projectedHandoff(failed, { ...record, repliedAt: now }, false, false, record.expiresAt)).toBe("replied");
  expect(projectedHandoff(failed, { ...record, closedAt: now }, false, true, record.expiresAt)).toBe("closed");
});

test.each([
  ["His lunchbox is still in my car. Is there food for him?", "lunch"],
  ["Can you set aside a meal today?", "lunch"],
  ["Can I bring a blanket at noon before nap?", "rest"],
  ["When can I drop off blanket for my child before the nap time?", "rest"],
  ["Should I bring a labeled blanket for preschool rest?", undefined],
  ["I found the lunch menu online. How much does a backup lunch cost?", undefined],
  ["What does a backup lunch cost?", undefined],
] as const)("distinguishes a classroom check from a general question in %s", (question, followUp) => {
  expect(requestedStaffFollowUp(question)).toBe(followUp);
});

test("a deadline never changes urgent guidance, allergy restrictions, or an existing review", () => {
  const question = "I forgot his lunchbox. Can you set aside lunch?";
  const urgent = { ...failed, outcome: "urgent" as const, risk: "urgent" as const };
  const restricted = { ...failed, outcome: "restricted" as const, risk: "sensitive" as const };
  const grounded = { ...failed, outcome: "answered" as const, intent: "backup_lunch" };
  const closed = { ...grounded, reasonCode: "center_closed" };
  const review = { ...grounded, outcome: "staff_review_pending" as const, pendingActionId: "approval" };
  for (const answer of [urgent, restricted, closed, review]) {
    expect(withStaffFollowUp(answer, question)).toEqual(answer);
    expect(canAskStaff(answer)).toBe(false);
  }
  const contextualized = withStaffFollowUp(grounded, question);
  expect(projectedHandoff(contextualized, null, true, false, now)).toBe("offered");
  expect(projectedHandoff(contextualized, null, false, false, now)).toBe("unavailable");
  expect(canAskStaff(grounded)).toBe(false);
});
