import { NextRequest } from "next/server";
import { beforeEach, expect, test, vi } from "vitest";
import { GET as catalog } from "../../app/api/knowledge/route.ts";
import { GET as detail, POST as publish } from "../../app/api/knowledge/records/[id]/route.ts";

const fake = vi.hoisted(() => ({
  session: vi.fn(), list: vi.fn(), read: vi.fn(), publish: vi.fn(), workspace: vi.fn(),
}));
vi.mock("../../app/api/desk-http.ts", async original => ({
  ...await original<typeof import("../../app/api/desk-http.ts")>(), signedSession: fake.session,
}));
vi.mock("../../app/api/desk-runtime.ts", () => ({
  db: () => ({ pool: {} }), deskClock: () => ({ now: () => new Date("2027-11-10T18:00:00Z") }),
}));
vi.mock("../../src/adapters/postgres-chat.ts", () => ({ inWorkspace: fake.workspace }));
vi.mock("../../src/adapters/postgres-knowledge-catalog.ts", () => ({
  listKnowledge: fake.list, readKnowledge: fake.read, publishKnowledge: fake.publish,
}));

const id = "00000000-0000-4000-8000-000000000001";
const params = (recordId = id) => ({ params: Promise.resolve({ id: recordId }) });
const request = () => new NextRequest("http://desk.local/");
const draft = { expectedVersion: 1, kind: "policy", content: "Updated.", title: "Policy",
  effectiveFrom: "2027-11-10", effectiveUntil: null, audience: "all", confirmed: true };
const post = (data: unknown = draft) => new NextRequest("http://desk.local/", { method: "POST", body: JSON.stringify(data) });

beforeEach(() => {
  vi.resetAllMocks();
  fake.session.mockResolvedValue({ role: "staff" });
  fake.workspace.mockImplementation((_pool: unknown, _session: unknown, run: (db: unknown) => unknown) => run({}));
});

test("catalog and record routes deny parents and unauthenticated requests", async () => {
  fake.session.mockResolvedValue({ role: "parent" });
  expect((await catalog(request())).status).toBe(401);
  expect((await detail(request(), params())).status).toBe(401);
  fake.session.mockResolvedValue(null);
  expect((await publish(post(), params())).status).toBe(401);
  expect(fake.workspace).not.toHaveBeenCalled();
});

test("catalog and detail distinguish scoped records from missing workspaces or records", async () => {
  fake.list.mockResolvedValueOnce(null).mockResolvedValueOnce([]);
  expect((await catalog(request())).status).toBe(404);
  expect(await (await catalog(request())).json()).toEqual([]);
  expect((await detail(request(), params("bad"))).status).toBe(400);
  fake.read.mockResolvedValueOnce(null).mockResolvedValueOnce({ id });
  expect((await detail(request(), params())).status).toBe(404);
  expect(await (await detail(request(), params())).json()).toEqual({ id });
});

test("publication validates the boundary and surfaces storage outcomes", async () => {
  expect((await publish(post(), params("bad"))).status).toBe(400);
  expect((await publish(post({ ...draft, confirmed: false }), params())).status).toBe(400);
  for (const [result, status] of [["invalid", 400], ["conflict", 409], ["missing", 404], ["published", 200]] as const) {
    fake.publish.mockResolvedValueOnce(result);
    fake.read.mockResolvedValueOnce({ id, latestVersion: 2 });
    expect((await publish(post(), params())).status).toBe(status);
  }
  expect(fake.workspace).toHaveBeenCalledWith({}, { role: "staff" }, expect.any(Function), true);
  fake.workspace.mockResolvedValueOnce(null);
  expect((await publish(post(), params())).status).toBe(404);
});
