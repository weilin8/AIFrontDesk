import { expect } from "vitest";
import type { ReadTools } from "../../src/application/read-tools.ts";
import type { RequestContext } from "../../src/domain/request-context.ts";

export const readClock = { now: () => new Date("2027-11-10T18:00:00Z") };
const day = { onDate: "2027-11-10" };

export async function expectReadTools(tools: ReadTools, context: RequestContext) {
  const tuition = await tools.tuition(context, { program: "infant", ...day });
  expect(tuition).toMatchObject({
    status: "ok", observedAt: "2027-11-10T18:00:00.000Z",
    data: { amountInCents: 185000, currency: "USD", interval: "month" },
    sources: [{ type: "tuition", version: 2 }],
  });
  expect(await tools.calendar(context, { onDate: "2027-11-11" })).toMatchObject({
    status: "ok", data: { status: "closed", reason: "Veterans Day" }, sources: [{ type: "calendar", version: 1 }],
  });
  expect(await tools.calendar(context, { onDate: "2029-11-11" })).toMatchObject({ status: "not_found", sources: [] });
  expect(await tools.meals(context, day)).toMatchObject({
    status: "ok", data: { items: ["Rice", "Beans"] }, sources: [{ type: "menu", version: 1 }],
  });
  expect(await tools.policySearch(context, { topic: "backup_lunch", ...day })).toMatchObject({
    status: "ok", data: [{ body: "Backup lunch is available on open days." }], sources: [{ type: "policy", version: 2 }],
  });
  expect(await tools.tourAvailability(context, { onDate: "2027-11-15" })).toMatchObject({
    status: "ok", data: [{ startsAt: "2027-11-15T18:00:00Z", timeZone: "America/Los_Angeles" }], sources: [{ type: "tour_slot", version: 1 }],
  });
  await expect(tools.calendar(context, { ...day, workspaceId: context.workspaceId })).rejects.toThrow();
}
