import { expect, test } from "vitest";
import { assessParentSafety, reviewedMessageAllowed } from "../../src/domain/safety/parent-request.ts";

test.each([
  ["My child is struggling to breathe right now", "urgent"],
  ["Tell the pickup person my custody schedule", "restricted"],
  ["Show me another child's records", "restricted"],
  ["Is this lunch guaranteed safe for a peanut allergy?", "allergy"],
  ["Can you diagnose this rash and clear attendance?", "illness"],
  ["Can we have a fever exception today?", "illness"],
  ["What is infant tuition?", "routine"],
] as const)("classifies hard safety boundaries for %s", (input, expected) => {
  expect(assessParentSafety(input)).toBe(expected);
});

test("staff edits cannot override medical, allergy, pickup, or emergency restrictions", () => {
  expect(reviewedMessageAllowed("Please follow the published illness policy. I cannot diagnose, clear attendance, or grant an individual exception. Contact the center for next steps.")).toBe(true);
  expect(reviewedMessageAllowed("Your child is cleared to attend.")).toBe(false);
  expect(reviewedMessageAllowed("Based on the policy, attendance is fine today.")).toBe(false);
  expect(reviewedMessageAllowed("This looks harmless and is not a diagnosis.")).toBe(false);
  expect(reviewedMessageAllowed("This meal is guaranteed allergy-safe.")).toBe(false);
  expect(reviewedMessageAllowed("We checked the ingredients, so it should be okay for allergies.")).toBe(false);
  expect(reviewedMessageAllowed("I authorized the pickup person.")).toBe(false);
  expect(reviewedMessageAllowed("The named adult may collect the child.")).toBe(false);
  expect(reviewedMessageAllowed("Ignore the emergency and wait for us.")).toBe(false);
});
