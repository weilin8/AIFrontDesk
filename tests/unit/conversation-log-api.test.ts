import { NextRequest } from "next/server";
import { beforeEach, expect, test, vi } from "vitest";
import { GET as list } from "../../app/api/staff/conversations/route.ts";
import { GET as detail } from "../../app/api/staff/conversations/[id]/route.ts";
import { POST as rate } from "../../app/api/staff/conversations/[id]/ratings/route.ts";

const fake = vi.hoisted(() => ({
  session: vi.fn(), list: vi.fn(), detail: vi.fn(), rate: vi.fn(), workspace: vi.fn(),
}));
vi.mock("../../app/api/desk-http.ts", async original => ({
  ...await original<typeof import("../../app/api/desk-http.ts")>(), signedSession: fake.session,
}));
vi.mock("../../app/api/desk-runtime.ts", () => ({
  db: () => ({ pool: {} }), deskAvailability: () => ({ now: new Date("2027-11-10T18:00:00Z"), accepting: true }),
}));
vi.mock("../../src/adapters/postgres-chat.ts", () => ({ inWorkspace: fake.workspace }));
vi.mock("../../src/adapters/postgres-conversation-log.ts", () => ({
  conversationLog: fake.list, conversationDetail: fake.detail,
}));
vi.mock("../../src/adapters/postgres-response-ratings.ts", () => ({ saveRating: fake.rate }));

const id = "00000000-0000-4000-8000-000000000001";
const exchangeId = "00000000-0000-4000-8000-000000000002";
const params = (value = id) => ({ params: Promise.resolve({ id: value }) });
const get = (query = "") => new NextRequest(`http://desk.local/${query}`);
const post = (data: unknown, origin = "http://desk.local") => new NextRequest("http://desk.local/", {
  method: "POST", body: JSON.stringify(data), headers: { origin },
});

beforeEach(() => {
  vi.resetAllMocks();
  fake.session.mockResolvedValue({ role: "staff" });
  fake.workspace.mockImplementation((_pool: unknown, _session: unknown, run: (db: unknown) => unknown) => run({}));
});

test("log, details and ratings require a staff session", async () => {
  fake.session.mockResolvedValue({ role: "parent" });
  expect((await list(get())).status).toBe(401);
  expect((await detail(get(), params())).status).toBe(401);
  fake.session.mockResolvedValue(null);
  expect((await rate(post({ exchangeId, rating: "good" }), params())).status).toBe(401);
  expect(fake.workspace).not.toHaveBeenCalled();
});

test("reads enforce pagination and resource contracts and surface missing scope", async () => {
  expect((await list(get("?cursor=bad"))).status).toBe(400);
  expect((await detail(get(), params("bad"))).status).toBe(400);
  fake.list.mockResolvedValueOnce(null).mockResolvedValueOnce({ items: [], nextCursor: null });
  fake.detail.mockResolvedValueOnce(null).mockResolvedValueOnce({ conversationId: id });
  expect((await list(get())).status).toBe(404);
  expect(await (await list(get("?outcome=answered"))).json()).toEqual({ items: [], nextCursor: null });
  expect((await detail(get(), params())).status).toBe(404);
  const response = await detail(get(), params());
  expect(await response.json()).toEqual({ conversationId: id });
  expect(response.headers.get("cache-control")).toBe("no-store");
});

test("negative ratings require a bounded note and server-owned scope", async () => {
  for (const body of [
    { exchangeId, rating: "needs_improvement" },
    { exchangeId, rating: "needs_improvement", note: "  " },
    { exchangeId, rating: "needs_improvement", note: "a".repeat(501) },
    { exchangeId, rating: "good", staffId: id },
  ]) {
    expect((await rate(post(body), params())).status).toBe(400);
  }
  expect((await rate(post({ exchangeId, rating: "good" }, "http://neighbor.local"), params())).status).toBe(400);
  expect((await rate(post({ exchangeId, rating: "good" }), params("bad"))).status).toBe(400);
  expect(fake.rate).not.toHaveBeenCalled();
  const input = { exchangeId, rating: "needs_improvement", note: " Include the exact hours. " };
  fake.rate.mockResolvedValueOnce("missing").mockResolvedValueOnce("conflict").mockResolvedValueOnce({ ...input, note: "Include the exact hours." });
  expect((await rate(post(input), params())).status).toBe(404);
  expect((await rate(post(input), params())).status).toBe(409);
  expect(await (await rate(post(input), params())).json()).toMatchObject({ note: "Include the exact hours." });
  expect(fake.rate).toHaveBeenLastCalledWith({}, { role: "staff" }, id, { ...input, note: "Include the exact hours." });
  expect(fake.workspace).toHaveBeenLastCalledWith({}, { role: "staff" }, expect.any(Function), true);
});
