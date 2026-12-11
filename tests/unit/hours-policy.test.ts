import { expect, test } from "vitest";
import { regularHours } from "../../src/application/hours-policy.ts";

test.each(["", "08:00", "08:00–08:00", "08:00–07:00", "25:00–25:30", "08:00–17:00–18:00", "08:00–25:30"])("rejects invalid hours %s", value => {
  expect(regularHours(value)).toBeNull();
});
