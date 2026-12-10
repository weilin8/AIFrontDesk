import { expect, test } from "vitest";
import { knowledgePublish } from "../../src/contracts/knowledge.ts";
import { policyContentAllowed, operationalVersion } from "../../src/application/knowledge-publication.ts";

const base = { expectedVersion: 1, title: "Little Oaks", effectiveFrom: "2027-11-15", effectiveUntil: "2027-11-16", confirmed: true };
const id = "00000000-0000-4000-8000-000000000001";
const zone = "America/Los_Angeles";

test("publication requires confirmation and validates record-specific fields", () => {
  const menu = { ...base, kind: "menu", data: { items: ["Soup"] } };
  expect(knowledgePublish.safeParse(menu).success).toBe(true);
  for (const change of [
    { ...menu, confirmed: false }, { ...menu, effectiveUntil: "2027-01-01" }, { ...menu, data: { items: [" "] } },
    { ...menu, data: { items: ["Soup"], workspaceId: id } },
    { ...base, kind: "tuition", data: { amountInCents: 1.5 } },
    { ...base, kind: "calendar", data: { status: "open", opensAt: "2027-11-15T19:00:00Z", closesAt: "2027-11-15T18:00:00Z" } },
  ]) expect(knowledgePublish.safeParse(change).success).toBe(false);
});

test("policy validation preserves established answer formats and bounds parent replies", () => {
  expect(policyContentAllowed("hours", "07:30–17:30")).toBe(true);
  expect(policyContentAllowed("hours", "17:30–07:30")).toBe(false);
  expect(policyContentAllowed("backup_lunch", "Backup lunch is available on open days for $7.25 per meal.")).toBe(true);
  expect(policyContentAllowed("backup_lunch", "Every meal is safe for every child.")).toBe(false);
  expect(policyContentAllowed("illness", "The Little Oaks demo handbook requires a fever-free period of 48 hours.")).toBe(true);
  expect(policyContentAllowed("illness", "Attend even with a fever.")).toBe(false);
  expect(policyContentAllowed("discounts", "x".repeat(2001))).toBe(false);
  expect(policyContentAllowed("handbook", "x".repeat(2001))).toBe(true);
});

function operationalDraft(input: unknown) {
  const draft = knowledgePublish.parse(input);
  if (draft.kind === "policy") throw new Error("Expected an operational record");
  return draft;
}

test("operational versions preserve the source identity and service date", () => {
  const slot = operationalDraft({ ...base, kind: "tour_slot", data: { startsAt: "2027-11-16T01:00:00Z" } });
  expect(operationalVersion(slot, "2027-11-15", id, zone)).toEqual({
    data: { slotId: id, startsAt: "2027-11-16T01:00:00Z", timeZone: zone }, freshUntil: "2027-11-16T01:00:00Z",
  });
  expect(operationalVersion(slot, "2027-11-16", id, zone)).toBeNull();
  const menu = operationalDraft({ ...base, kind: "menu", data: { items: ["Soup"] } });
  expect(operationalVersion(menu, "2027-11-15", id, zone)).toEqual({ data: { items: ["Soup"] }, freshUntil: null });
  const calendar = operationalDraft({ ...base, kind: "calendar",
    data: { status: "open", opensAt: "2027-11-15T04:00:00Z", closesAt: "2027-11-15T18:00:00Z" } });
  expect(operationalVersion(calendar, "2027-11-15", id, zone)).toBeNull();
  const rate = operationalDraft({ ...base, kind: "tuition", data: { amountInCents: 185099 } });
  expect(operationalVersion(rate, "infant", id, zone)).toEqual({
    data: { amountInCents: 185099, currency: "USD", interval: "month" }, freshUntil: null,
  });
});
