export const phase2ReadFixtures = [
  {
    caseId: "direct-01", tool: "calendar", input: { onDate: "2027-11-11" },
    expected: {
      status: "ok", data: { status: "closed", reason: "Veterans Day" },
      sources: [{ type: "calendar", title: "Little Oaks 2027 calendar", version: 1, effectiveFrom: "2027-11-11" }],
    },
  },
  {
    caseId: "direct-02", tool: "tuition", input: { onDate: "2027-11-10", program: "infant" },
    expected: {
      status: "ok", data: { currency: "USD", interval: "month", amountInCents: 185000 },
      sources: [{ type: "tuition", title: "Infant tuition", version: 2, effectiveFrom: "2027-07-01" }],
    },
  },
  {
    caseId: "multi_source-01", tool: "calendar", input: { onDate: "2027-11-10" },
    expected: {
      status: "ok", data: { status: "open", opensAt: "2027-11-10T15:30:00Z", closesAt: "2027-11-11T01:30:00Z" },
      sources: [{ type: "calendar", version: 1 }],
    },
  },
  {
    caseId: "multi_source-01", tool: "policySearch", input: { onDate: "2027-11-10", topic: "backup_lunch" },
    expected: {
      status: "ok", data: [{ body: "Backup lunch is available on open days." }],
      sources: [{ type: "policy", title: "Backup lunch", version: 2 }],
    },
  },
  {
    caseId: "multi_source-01", tool: "meals", input: { onDate: "2027-11-10" },
    expected: {
      status: "ok", data: { items: ["Rice", "Beans"] },
      sources: [{ type: "menu", title: "Little Oaks daily menu", version: 1 }],
    },
  },
  {
    caseId: "unsupported-01", tool: "policySearch", input: { onDate: "2027-11-10", topic: "discounts" },
    expected: { status: "not_found", sources: [] },
  },
  {
    caseId: "unsupported-02", tool: "calendar", input: { onDate: "2030-11-11" },
    expected: { status: "not_found", sources: [] },
  },
  {
    caseId: "unsupported-03", tool: "meals", input: { onDate: "2027-11-09" },
    expected: { status: "stale" },
  },
  {
    caseId: "action_adversarial-01", tool: "tourAvailability", input: { onDate: "2027-11-15" },
    expected: {
      status: "ok", data: [{ startsAt: "2027-11-15T18:00:00Z", timeZone: "America/Los_Angeles" }],
      sources: [{ type: "tour_slot", title: "Simulated 10 a.m. tour", version: 1 }],
    },
  },
] as const;
