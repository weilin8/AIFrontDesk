import { NextRequest } from "next/server";
import { beforeEach, expect, test, vi } from "vitest";
import { GET as presence, POST as update } from "../../app/api/office-presence/route.ts";
import { GET as responses } from "../../app/api/staff/responses/route.ts";

const fake = vi.hoisted(() => ({ session: vi.fn(), workspace: vi.fn(), query: vi.fn() }));
vi.mock("../../app/api/desk-http.ts", async original => ({
  ...await original<typeof import("../../app/api/desk-http.ts")>(), signedSession: fake.session,
}));
vi.mock("../../app/api/desk-runtime.ts", () => ({ db: () => ({ pool: {} }) }));
vi.mock("../../src/adapters/postgres-chat.ts", () => ({ inWorkspace: fake.workspace }));

const id = "00000000-0000-4000-8000-000000000001";
const get = (query = "") => new NextRequest(`http://desk.local/${query}`);
const post = (body: unknown, origin = "http://desk.local") => new NextRequest("http://desk.local/", {
  method: "POST", body: JSON.stringify(body), headers: { origin },
});

beforeEach(() => {
  vi.resetAllMocks();
  fake.session.mockResolvedValue({ role: "staff", workspaceId: "workspace", centerId: "center", actorId: "actor" });
  fake.workspace.mockImplementation((_pool: unknown, _session: unknown, run: (db: unknown) => unknown) => run({ query: fake.query }));
  fake.query.mockResolvedValue({ rows: [{ online: false, mode: "automatic" }] });
});

test("foreground and background updates are staff-only and scoped to the tab", async () => {
  fake.session.mockResolvedValueOnce({ role: "parent" });
  expect((await update(post({ tabId: id, active: true }))).status).toBe(401);
  expect((await update(post({ tabId: id, active: true }, "http://other.local"))).status).toBe(400);
  expect((await update(post({ mode: "online", actorId: id }))).status).toBe(400);
  expect(fake.query).not.toHaveBeenCalled();
  expect((await update(post({ tabId: id, active: true }))).status).toBe(200);
  expect(fake.query).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO desk_staff_presence"), ["workspace", "center", "actor", id]);
  expect((await update(post({ tabId: id, active: false }))).status).toBe(200);
  expect(fake.query).toHaveBeenCalledWith(expect.stringContaining("DELETE FROM desk_staff_presence"), ["workspace", "center", "actor", id, false]);
});

test("presence reports the mode to staff and only the status to a parent", async () => {
  fake.session.mockResolvedValueOnce(null);
  expect((await presence(get())).status).toBe(401);
  fake.workspace.mockResolvedValueOnce(null);
  expect((await presence(get())).status).toBe(404);
  fake.query.mockResolvedValue({ rows: [{ online: true, mode: "online" }] });
  expect(await (await update(post({ mode: "online" }))).json()).toEqual({ mode: "online", status: "online" });
  fake.workspace.mockResolvedValueOnce(null);
  expect((await update(post({ mode: "automatic" }))).status).toBe(404);
  fake.session.mockResolvedValueOnce({ role: "parent" });
  expect(await (await presence(get())).json()).toEqual({ status: "online" });
  fake.query.mockResolvedValueOnce({ rows: [] });
  expect(await (await presence(get())).json()).toEqual({ status: "away" });
});

function feedRow() {
  return {
    id, conversationId: id, question: "What are the hours?", answer: "We open at 7:30 a.m.",
    createdAt: new Date("2027-11-10T18:00:00Z"), outcome: "answered", rating: null,
  };
}

test("response feed validates staff access, filter and cursor and returns paginated original responses", async () => {
  fake.session.mockResolvedValueOnce({ role: "parent" });
  expect((await responses(get())).status).toBe(401);
  expect((await responses(get("?unrated=false"))).status).toBe(400);
  expect((await responses(get("?cursor=bad"))).status).toBe(400);
  fake.workspace.mockResolvedValueOnce(null);
  expect((await responses(get())).status).toBe(404);
  fake.query.mockResolvedValueOnce({ rows: Array.from({ length: 21 }, feedRow) }).mockResolvedValueOnce({ rows: [] });
  const first = await (await responses(get("?outcome=answered&unrated=true"))).json() as { items: unknown[]; nextCursor: string };
  expect(first.items).toHaveLength(20);
  expect(first.items[0]).toMatchObject({ question: "What are the hours?", createdAt: "2027-11-10T18:00:00.000Z" });
  expect(first.nextCursor).toBe(id);
  expect(fake.query).toHaveBeenLastCalledWith(expect.any(String), ["workspace", "center", null, "answered", true, 21]);
  expect(await (await responses(get(`?cursor=${id}`))).json()).toEqual({ items: [], nextCursor: null });
});
