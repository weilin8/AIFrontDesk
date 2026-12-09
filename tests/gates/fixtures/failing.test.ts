import { expect, test } from "vitest";

test("a failing assertion blocks verification", () => {
  expect("actual").toBe("expected");
});
