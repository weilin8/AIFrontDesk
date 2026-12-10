import { expect, test } from "vitest";
import { createReadTools, type EvidenceRecord } from "../../src/application/read-tools.ts";
import type { RequestContext } from "../../src/domain/request-context.ts";
import { expectReadTools, readClock } from "../support/read-tools-contract.ts";

const id = "0982bc0a-2ee4-4cf4-891d-9bf5a19651f9";
const context: RequestContext = {
  workspaceId: id, centerId: id, role: "parent", actorId: id, conversationId: id,
  timezone: "America/Los_Angeles", clock: readClock,
};

function evidence(type: string, version: number, data: unknown, stale = false): EvidenceRecord {
  return {
    source: { type, recordId: id, version, title: "Synthetic source", effectiveFrom: "2027-01-01", effectiveUntil: null },
    data, stale,
  };
}

test("the read tool contract applies to a deterministic fake", async () => {
  const rows: Record<string, EvidenceRecord> = {
    "tuition:infant": evidence("tuition", 2, { amountInCents: 185000, currency: "USD", interval: "month" }),
    "calendar:2027-11-11": evidence("calendar", 1, { status: "closed", reason: "Veterans Day" }),
    "meals:2027-11-10": evidence("menu", 1, { items: ["Rice", "Beans"] }),
    "policySearch:backup_lunch": evidence("policy", 2, "Backup lunch is available on open days."),
    "tourAvailability:2027-11-15": evidence("tour_slot", 1, {
      slotId: id, startsAt: "2027-11-15T18:00:00Z", timeZone: "America/Los_Angeles",
    }),
  };
  await expectReadTools(createReadTools((scope, selection) => {
    expect(scope).toBe(context);
    const row = rows[`${selection.tool}:${selection.key}`];
    return Promise.resolve(row ? [row] : []);
  }), context);
});

test("handbook chapters remain distinct evidence instead of conflicting policies", async () => {
  const first = evidence("policy", 1, "Packing guidance");
  const second = evidence("policy", 1, "Meal guidance");
  second.source = { ...(second.source as object), recordId: "3f637b52-e653-46c6-9764-6d26b01e40e0" };
  const tools = createReadTools(() => Promise.resolve([first, second]));
  expect(await tools.handbook(context, { onDate: "2027-11-10" })).toMatchObject({
    status: "ok", data: [{ body: "Packing guidance" }, { body: "Meal guidance" }],
  });
});

test("tools fail closed when scoped storage is inaccessible or supplies malformed records", async () => {
  const day = { onDate: "2027-11-10" };
  const denied = createReadTools(() => Promise.resolve(null));
  const failed = createReadTools(() => Promise.reject(new Error("DB unavailable")));
  const badData = createReadTools(() => Promise.resolve([evidence("menu", 1, { items: [] })]));
  expect(await denied.meals(context, day)).toMatchObject({ status: "forbidden", sources: [] });
  expect(await failed.meals(context, day)).toMatchObject({ status: "unavailable", sources: [] });
  expect(await badData.meals(context, day)).toMatchObject({ status: "unavailable", sources: [] });
});

test("stale records yield provenance and competing active records yield a conflict", async () => {
  const policy = { topic: "backup_lunch", onDate: "2027-11-10" };
  const records = [evidence("policy", 1, "Older hours", true), evidence("policy", 2, "New hours"), evidence("policy", 1, "Other hours")];
  const tools = createReadTools(() => Promise.resolve(records));
  expect(await tools.policySearch(context, policy)).toMatchObject({
    status: "conflict", sources: [{ version: 2 }, { version: 1 }],
  });
  records.splice(1);
  expect(await tools.policySearch(context, policy)).toMatchObject({ status: "stale", sources: [{ version: 1 }] });
  records.push(evidence("policy", 2, "New hours"));
  expect(await tools.policySearch(context, policy)).toMatchObject({ status: "ok", sources: [{ version: 2 }] });
  const calendar = createReadTools(() => Promise.resolve([
    evidence("calendar", 1, { status: "closed", reason: "Veterans Day" }),
    evidence("calendar", 2, { status: "closed", reason: "Weekend" }),
  ]));
  expect(await calendar.calendar(context, { onDate: policy.onDate })).toMatchObject({
    status: "conflict", sources: [{ version: 1 }, { version: 2 }],
  });
});
