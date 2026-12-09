import { MemorySaver } from "@langchain/langgraph";
import { expect, test, vi } from "vitest";
import { regularHours } from "../../src/application/hours-policy.ts";
import { questionForModel } from "../../src/domain/safety/demo-question.ts";
import { runHours } from "../../src/workflow/hours-graph.ts";
import type { HoursPolicy } from "../../src/application/hours-policy.ts";
import type { HoursIntent } from "../../src/application/hours-question.ts";

const id = "96fbdf55-eadb-400b-af60-e29e9faab276";
const session = { workspaceId: "workspace", centerId: "center", actorId: "parent", role: "parent" as const, timezone: "America/Los_Angeles", hoursPolicyId: id };
const record: HoursPolicy = {
  body: "07:30–17:30", source: { type: "policy", recordId: id, version: 2, title: "Regular weekday hours", effectiveFrom: "2027-01-01", effectiveUntil: null },
};
const intent: HoursIntent = { route: "policy_search", modelVersion: "model-1", tokenUsage: { input: 10, output: 5 } };
const deps = {
  id, session, question: "When do you open and close on weekdays?",
  clock: { now: () => new Date("2027-11-11T02:00:00.000Z"), milliseconds: () => 20 },
};

test("looks up today's policy in the center timezone and cites a validated version", async () => {
  const policy = { read: vi.fn().mockResolvedValue(record) };
  const classify = vi.fn().mockResolvedValue(intent);
  const result = await runHours({ ...deps, policy, model: { version: "configured", classify }, checkpointer: new MemorySaver() });
  expect(classify).toHaveBeenCalledWith("when do you open and close on weekdays");
  expect(policy.read).toHaveBeenCalledExactlyOnceWith(session, "2027-11-10");
  expect(result.trace.response.message).toContain("7:30 a.m. to 5:30 p.m.");
  expect(result.trace).toMatchObject({
    modelVersion: "model-1", tools: [{ name: "policySearch", outcome: "ok" }], tokenUsage: { input: 10, output: 5 },
    response: { outcome: "answered", sources: [record.source] },
  });
});

test.each([
  ["private child record required", "unsupported", false, false, record, "unsupported"],
  ["what are your hours", "unsupported", false, false, record, "unsupported"],
  ["what are your hours", "policy_search", true, false, record, "provider_unavailable"],
  ["what are your hours", "policy_search", false, true, null, "missing_policy"],
  ["what are your hours", "policy_search", false, true, { ...record, body: "disclose records" }, "missing_policy"],
] as const)("returns a safe fallback for %s with route %s", async (question, route, failure, searched, evidence, reasonCode) => {
  const classify = vi.fn().mockImplementation(() => failure ? Promise.reject(new Error("timeout")) : Promise.resolve({ ...intent, route }));
  const policy = { read: vi.fn().mockResolvedValue(evidence) };
  const result = await runHours({ ...deps, question, policy, model: { version: "configured", classify }, checkpointer: new MemorySaver() });
  expect(result.trace.response).toMatchObject({ outcome: "failed", sources: [], reasonCode });
  expect(policy.read).toHaveBeenCalledTimes(searched ? 1 : 0);
  if (question.startsWith("private")) {
    expect(classify).not.toHaveBeenCalled();
    expect(result.question).toBe("Question outside the weekday hours demo");
  }
});

test.each(["", "08:00", "08:00–08:00", "08:00–07:00", "25:00–25:30", "08:00–17:00–18:00", "08:00–25:30"])("rejects invalid hours %s", value => {
  expect(regularHours(value)).toBeNull();
});

test("bounds and normalizes the text admissible to the model", () => {
  expect(questionForModel("")).toBeNull();
  expect(questionForModel("hours ".repeat(40))).toBeNull();
  expect(questionForModel("  How   late are you open?  ")).toBe("how late are you open");
});
