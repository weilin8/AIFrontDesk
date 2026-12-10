import { expect, test } from "vitest";
import { canAskStaff, explicitlyRequestsStaff, projectedHandoff } from "../../src/application/staff-handoff.ts";
import type { AgentAnswer } from "../../src/contracts/api.ts";

const now = new Date("2026-12-10T12:00:00Z");
const record = { expiresAt: new Date("2026-12-11T12:00:00Z"), repliedAt: null, closedAt: null, replyMessage: null };
const failed: AgentAnswer = { outcome: "failed", message: "I couldn't verify this.", reasonCode: "unsupported", sources: [], intent: "unsupported", risk: "routine" };

test("only routine failed answers may offer staff contact", () => {
  expect(explicitlyRequestsStaff("Could I speak with a staff member?")).toBe(true);
  expect(explicitlyRequestsStaff("Can a staff member help?")).toBe(true);
  expect(explicitlyRequestsStaff("Does staff need me to bring lunch?")).toBe(false);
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
