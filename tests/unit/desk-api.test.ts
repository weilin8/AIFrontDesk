import { GET as localSession, POST as profile } from "../../app/api/demo/profile/route.ts";
import { POST as handoff } from "../../app/api/conversations/[id]/handoff/route.ts";
import { GET as reviewDetail } from "../../app/api/reviews/[id]/route.ts";
import { POST as staffReply } from "../../app/api/reviews/[id]/reply/route.ts";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { POST as chat } from "../../app/api/chat/route.ts";
import { GET as conversation } from "../../app/api/conversations/[id]/route.ts";
import { POST as publish } from "../../app/api/policies/[id]/publish/route.ts";
import { GET as policy } from "../../app/api/demo/hours/route.ts";
import { POST as reset } from "../../app/api/demo/reset/route.ts";
import { GET as metrics } from "../../app/api/metrics/route.ts";
import { GET as reviews } from "../../app/api/reviews/route.ts";
import { POST as disposition } from "../../app/api/reviews/[id]/disposition/route.ts";
import { GET as traces } from "../../app/api/traces/route.ts";
import { db, configuredModel } from "../../app/api/desk-runtime.ts";
import { provisionWorkspace } from "../../src/adapters/demo-workspaces.ts";
import { openAIFrontDesk } from "../../src/adapters/openai-front-desk.ts";

const fakes = vi.hoisted(() => ({ query: vi.fn(), release: vi.fn(), provider: vi.fn() }));

vi.mock("pg", () => {
  class Pool {
    query = fakes.query;
    connect() {
      return Promise.resolve({ query: fakes.query, release: fakes.release });
    }
  }
  return { default: { Pool } };
});
vi.mock("@langchain/langgraph-checkpoint-postgres", async () => {
  const { MemorySaver } = await import("@langchain/langgraph");
  return { PostgresSaver: vi.fn(function () { return new MemorySaver(); }) };
});
vi.mock("openai", () => {
  class OpenAI {
    responses = { parse: fakes.provider };
  }
  return { default: OpenAI };
});

const id = "d22bceed-91da-4dee-8556-f284471b0f28";
const otherId = "fa813714-1ffe-4e3d-a752-a93cb1fb3735";
const actor = { workspaceId: id, centerId: id, actorId: id, hoursPolicyId: id, role: "staff" };
const record = { recordId: id, version: 2, title: "Regular hours", body: "08:00–17:00", effectiveFrom: "2027-01-01", effectiveUntil: null };
const payload = {
  title: record.title, expectedVersion: 1, content: record.body, audience: "all",
  effectiveFrom: record.effectiveFrom, effectiveUntil: record.effectiveUntil,
};
const params = (value = id) => ({ params: Promise.resolve({ id: value }) });
const provider = { status: "completed", model: "fixture", output_parsed: { route: "hours" }, usage: { input_tokens: 10, output_tokens: 8 } };

let requestRole = "staff";

function request(data?: unknown, authenticated = true, path = "/") {
  return new NextRequest(`http://127.0.0.1:3030${path}`, {
    method: data === undefined ? "GET" : "POST",
    body: data === undefined ? null : JSON.stringify(data),
    headers: { ...(authenticated && { cookie: `desk_session_${requestRole}=${id}`, "x-desk-demo-profile": requestRole }), "content-type": "application/json" },
  });
}

function policyEvidence(result: boolean) {
  if (!result) return [];
  const { body, ...source } = record;
  return [{ source: { type: "policy", ...source }, data: body, stale: false }];
}

function resultRows(statement: string, result: boolean) {
  if (statement.startsWith("WITH authorized") && statement.includes("desk_policy_versions")) return { rows: policyEvidence(result) };
  if (statement.includes("AS reset")) return { rows: [{ reset: result }] };
  if (statement.includes("desk_policy_versions")) return { rows: result ? [record] : [] };
  return undefined;
}

function queries(role: string, { workspace = true, found = true, result = true, allowed = true } = {}) {
  requestRole = role;
  let exchange: { question: unknown; trace: unknown; createdAt: Date } | undefined;
  function workspaceLookup(statement: string) {
    if (statement.includes("credential_hash =")) return { rows: found ? [{ ...actor, role }] : [] };
    if (statement.includes("FOR SHARE") || statement.includes("FOR UPDATE")) return { rowCount: workspace ? 1 : 0 };
    if (statement.startsWith("SELECT 1 FROM desk_conversations")) return { rowCount: found ? 1 : 0 };
    return undefined;
  }
  fakes.query.mockImplementation((statement: string, args: unknown[] = []) => {
    const lookup = workspaceLookup(statement);
    if (lookup) return lookup;
    if (statement.includes("count(*)")) return { rows: [{ allowed }] };
    if (statement.startsWith("INSERT INTO desk_exchanges")) exchange = { question: args[5], trace: args[6], createdAt: new Date("2027-11-10T18:00:00Z") };
    if (statement.includes("desk_exchanges")) return { rows: exchange ? [exchange] : [] };
    const stored = resultRows(statement, result);
    if (stored) return stored;
    return { rowCount: 1 };
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("DESK_LOCAL_DEMO_PORT", "3030");
  vi.stubEnv("DESK_LOCAL_DEMO_SECRET", "unit-test-local-picker");
  vi.stubEnv("DATABASE_URL", "postgresql://fixture/database");
  vi.stubEnv("AI_GATEWAY_API_KEY", "");
  vi.stubEnv("AI_GATEWAY_MODEL", "");
  vi.stubEnv("AI_GATEWAY_BASE_URL", "");
  vi.stubEnv("OPENAI_API_KEY", "");
  vi.stubEnv("OPENAI_MODEL", "");
  vi.stubEnv("DESK_STAFF_AVAILABILITY", "accepting");
  vi.stubEnv("DESK_DEMO_CLOCK", "2027-11-10T18:00:00Z");
  queries("staff");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("legacy root credentials and expired scoped sessions cannot authorize requests", async () => {
  const legacy = new NextRequest("http://127.0.0.1:3030/", { headers: { cookie: `desk_session=${id}` } });
  expect((await policy(legacy)).status).toBe(401);
  expect((await policy(request(undefined, false))).status).toBe(401);
  queries("staff", { found: false });
  expect((await policy(request())).status).toBe(401);
  const keys = await provisionWorkspace(db().pool);
  expect(keys.parent).not.toBe(keys.staff);
  expect(fakes.query.mock.lastCall?.[1]).not.toContain(keys.parent);
});

test("operator endpoints require staff in scope and distinguish invalid, stale, and valid publishing", async () => {
  expect((await policy(request())).status).toBe(200);
  expect((await traces(request())).status).toBe(200);
  expect((await reset(request())).status).toBe(200);
  expect((await publish(request(payload), params())).status).toBe(200);
  expect((await publish(request(payload), params(otherId))).status).toBe(404);
  expect((await publish(request(payload), params("wrong"))).status).toBe(400);
  expect((await publish(request({ ...payload, content: "17:00–08:30" }), params())).status).toBe(400);
  expect((await publish(request({}), params())).status).toBe(400);
  queries("staff", { result: false });
  expect((await policy(request())).status).toBe(404);
  expect((await reset(request())).status).toBe(409);
  expect((await publish(request(payload), params())).status).toBe(409);
  queries("parent");
  expect((await policy(request())).status).toBe(401);
  expect((await traces(request())).status).toBe(401);
  expect((await reset(request())).status).toBe(401);
  expect((await publish(request(payload), params())).status).toBe(401);
});

test("parent chat keeps history without disclosing evidence, enforces scope and avoids provider calls for invalid requests", async () => {
  expect((await chat(request({ message: "What are your hours?" }))).status).toBe(401);
  expect((await conversation(request(), params())).status).toBe(401);
  queries("parent");
  expect((await chat(request({ message: "What are your hours?", actorId: id }))).status).toBe(400);
  expect((await conversation(request(), params("bad"))).status).toBe(400);
  vi.stubEnv("OPENAI_API_KEY", "unit-test-fixture");
  vi.stubEnv("OPENAI_MODEL", "fixture");
  fakes.provider.mockResolvedValue(provider);
  const response = await chat(request({ message: "What are your hours?" }));
  expect(response.status).toBe(200);
  const body: unknown = await response.json();
  expect(body).toMatchObject({ latestResponse: { outcome: "answered", message: "Regular Monday through Friday hours are 8:00 a.m. to 5:00 p.m. Pacific time." } });
  expect(body).not.toHaveProperty("latestResponse.sources");
  expect((await conversation(request(), params())).status).toBe(200);
  queries("parent", { workspace: false });
  expect((await chat(request({ message: "What are your hours?" }))).status).toBe(404);
  expect((await conversation(request(), params())).status).toBe(404);
  queries("parent", { allowed: false });
  expect((await chat(request({ message: "What are your hours?" }))).status).toBe(429);
  expect(fakes.provider).toHaveBeenCalledTimes(1);
});

test("provider errors, lost dependencies and missing provider metadata fail safely", async () => {
  expect(configuredModel().version).toBe("unconfigured");
  await expect(configuredModel().classify("what are your hours")).rejects.toThrow();
  fakes.provider.mockResolvedValue({ ...provider, usage: null });
  await expect(openAIFrontDesk("fixture", "fixture").classify("when do you open")).resolves.toMatchObject({ tokenUsage: null });
  fakes.provider.mockResolvedValue({ ...provider, status: "incomplete" });
  await expect(openAIFrontDesk("fixture", "fixture").classify("when do you open")).rejects.toThrow();
  fakes.provider.mockResolvedValue({ ...provider, output_parsed: null });
  await expect(openAIFrontDesk("fixture", "fixture").classify("when do you open")).rejects.toThrow();
  vi.stubEnv("DATABASE_URL", "");
  expect((await policy(request())).status).toBe(503);
  vi.stubEnv("DATABASE_URL", "postgresql://fixture/database");
  fakes.query.mockRejectedValue(new Error("synthetic outage"));
  expect((await policy(request())).status).toBe(503);
});

test("operator metrics and review routes enforce staff scope and disposition rules", async () => {
  const stamp = new Date("2027-11-10T18:00:00.000Z");
  fakes.query.mockImplementation((statement: string) => {
    if (statement.includes("credential_hash =")) return { rows: [actor] };
    if (statement.includes("WITH event_counts")) return { rows: [{ pendingReviews: 1, openGaps: 1, events: [] }] };
    if (statement.includes("SELECT id, reason")) return { rows: [{ id, reason: "unsupported", sources: [], status: "pending", createdAt: stamp }] };
    if (statement.includes("SELECT status, reason")) return { rows: [{ status: "pending", reason: "unsupported" }] };
    return { rowCount: 1 };
  });
  expect(await (await metrics(request())).json()).toEqual({ pendingReviews: 1, openGaps: 1, events: [] });
  expect(await (await reviews(request())).json()).toMatchObject({ items: [{ id, traceId: id, createdAt: stamp.toISOString() }], nextCursor: null });
  expect((await reviews(request(undefined, true, "/?status=wrong"))).status).toBe(400);
  expect((await disposition(request({ status: "wrong" }), params())).status).toBe(400);
  expect((await disposition(request({ status: "resolved" }), params())).status).toBe(409);
  expect((await disposition(request({ status: "resolved", replayTraceId: otherId }), params())).status).toBe(200);
  const saved = await disposition(request({ status: "dismissed" }), params());
  expect(saved.status).toBe(200);
  expect(await saved.json()).toEqual({ status: "dismissed" });
  fakes.query.mockImplementation((statement: string) => {
    if (statement.includes("credential_hash =")) return { rows: [actor] };
    if (statement.includes("SELECT status, reason")) return { rows: [{ status: "dismissed" }] };
    return { rowCount: 1 };
  });
  expect((await disposition(request({ status: "resolved" }), params())).status).toBe(409);
  queries("staff", { workspace: false });
  expect((await metrics(request())).status).toBe(404);
  expect((await reviews(request())).status).toBe(404);
  expect((await disposition(request({ status: "resolved" }), params())).status).toBe(404);
  queries("parent");
  expect((await metrics(request())).status).toBe(401);
  expect((await reviews(request())).status).toBe(401);
  expect((await disposition(request({ status: "resolved" }), params())).status).toBe(401);
});

test("local profile bootstrap requires the dedicated launcher and matching origin", async () => {
  function local(origin = "http://127.0.0.1:56790", host = "127.0.0.1:56790", input: object = { role: "staff" }) {
    return new NextRequest("http://127.0.0.1:56790/api/demo/profile", {
      method: "POST", headers: { host, origin, "x-desk-demo-profile": "staff" }, body: JSON.stringify(input),
    });
  }
  vi.stubEnv("DESK_LOCAL_DEMO_SECRET", "unit-test-local-picker");
  vi.stubEnv("DESK_LOCAL_DEMO_PORT", "56790");
  vi.stubEnv("NODE_ENV", "production");
  expect((await profile(local())).status).toBe(503);
  vi.stubEnv("NODE_ENV", "development");
  expect((await profile(local("http://example.test", "example.test"))).status).toBe(503);
  expect((await profile(local("http://example.test"))).status).toBe(401);
  expect((await profile(local(undefined, undefined, { role: "staff", actorId: id }))).status).toBe(400);
  for (const body of ["invalid", "x".repeat(16_385)]) {
    const malformed = new NextRequest("http://127.0.0.1:56790/api/demo/profile", {
      method: "POST", headers: { host: "127.0.0.1:56790", origin: "http://127.0.0.1:56790", "x-desk-demo-profile": "staff" }, body,
    });
    expect((await profile(malformed)).status).toBe(400);
  }
  expect(fakes.query).not.toHaveBeenCalled();
  const response = await profile(local());
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ role: "staff" });
  expect(response.headers.get("set-cookie")).toContain("desk_demo_browser=");
  expect(response.headers.get("set-cookie")).toContain("desk_session_staff=");
  expect(response.headers.get("set-cookie")).toContain("Path=/demo/staff");
  expect(response.headers.get("set-cookie")).toContain("HttpOnly");
  const cookie = (response.headers.get("set-cookie") ?? "").split(",").map(value => value.trim().split(";")[0]).join("; ");
  const restore = new NextRequest("http://127.0.0.1:56790/api/demo/profile", { headers: { host: "127.0.0.1:56790", cookie, "x-desk-demo-profile": "staff" } });
  expect(await (await localSession(restore)).json()).toEqual({ role: "staff" });
  vi.stubEnv("DESK_LOCAL_DEMO_SECRET", "replacement-test-picker");
  expect((await localSession(restore)).status).toBe(401);
  vi.unstubAllEnvs();
});

const received = new Date("2027-11-10T18:00:00Z");
const deadline = new Date("2027-11-11T18:00:00Z");
const staffTrace = {
  id, modelVersion: "not_invoked", promptVersion: "fixture", graphVersion: "fixture", latencyMs: 1,
  response: { outcome: "failed", message: "Ask the center.", reasonCode: "staff_requested", sources: [], intent: "staff_contact", risk: "routine" },
  tools: [], guardrails: [], tokenUsage: null,
};
const mandatoryReview = { ...staffTrace, response: {
  ...staffTrace.response, outcome: "staff_review_pending", pendingActionId: id, reasonCode: "illness_review", intent: "illness", risk: "sensitive",
} };

function handoffQueries(role: string, {
  eligible = true, closed = false, exists = false, found = true, workspace = true,
} = {}) {
  requestRole = role;
  fakes.query.mockImplementation((statement: string) => {
    if (statement.includes("credential_hash =")) return { rows: [{ ...actor, role }] };
    if (statement.includes("FOR UPDATE")) return { rowCount: Number(workspace) };
    if (statement.includes("SELECT e.trace, h.exchange_id")) return {
      rows: found ? [{ trace: eligible ? staffTrace : mandatoryReview, closed, exists }] : [],
    };
    if (statement.includes("SELECT e.question, e.trace")) return {
      rows: [{ trace: staffTrace, question: "Can I speak to a person?", createdAt: received, handoffExpiresAt: deadline }],
    };
    return { rowCount: 1 };
  });
}

test("a handoff can be accepted only by the parent of an eligible saved exchange", async () => {
  const payload = { exchangeId: id };
  expect((await handoff(request(payload), params())).status).toBe(401);
  handoffQueries("parent");
  expect((await handoff(request(payload), params("bad"))).status).toBe(400);
  expect((await handoff(request({}), params())).status).toBe(400);
  handoffQueries("parent", { workspace: false });
  expect((await handoff(request(payload), params())).status).toBe(404);
  handoffQueries("parent", { found: false });
  expect((await handoff(request(payload), params())).status).toBe(404);
  handoffQueries("parent", { eligible: false });
  expect((await handoff(request(payload), params())).status).toBe(409);
  handoffQueries("parent", { closed: true });
  expect((await handoff(request(payload), params())).status).toBe(409);
  handoffQueries("parent");
  expect((await handoff(request(payload), params())).status).toBe(200);
  expect(fakes.query.mock.calls.filter(([sql]) => typeof sql === "string" && sql.includes("INSERT INTO desk_staff_handoffs"))).toHaveLength(1);
  handoffQueries("parent", { exists: true });
  vi.stubEnv("DESK_STAFF_AVAILABILITY", "unavailable");
  expect((await handoff(request(payload), params())).status).toBe(200);
  handoffQueries("parent");
  expect((await handoff(request(payload), params())).status).toBe(200);
  expect(fakes.query.mock.calls.filter(([sql]) => typeof sql === "string" && sql.includes("INSERT INTO desk_staff_handoffs"))).toHaveLength(1);
});

function replyQueries(role: string, reply: string | null, found: boolean, saved: boolean) {
  requestRole = role;
  fakes.query.mockImplementation((statement: string) => {
    if (statement.includes("credential_hash =")) return { rows: [{ ...actor, role }] };
    if (statement.includes("SELECT h.reply_message")) return { rows: found ? [{ reply_message: reply, staff_id: id, follow_up: null }] : [] };
    if (statement.includes("SET replied_at")) return { rowCount: Number(saved) };
    return { rowCount: 1 };
  });
}

test("draft replies require a pending handoff, validate the draft choice, and retry without another write", async () => {
  const reply = { reply: "follow_up" };
  replyQueries("parent", null, true, true);
  expect((await staffReply(request(reply), params())).status).toBe(401);
  replyQueries("staff", null, true, true);
  expect((await staffReply(request(reply), params("bad"))).status).toBe(400);
  expect((await staffReply(request({ reply: "arbitrary message" }), params())).status).toBe(400);
  expect((await staffReply(request({ reply: "lunch_confirmed" }), params())).status).toBe(409);
  expect((await staffReply(request(reply), params())).status).toBe(200);
  replyQueries("staff", "Thanks for reaching out to Little Oaks. Please contact the center office so we can help with your question.", true, false);
  expect((await staffReply(request(reply), params())).status).toBe(200);
  expect(fakes.query.mock.calls.filter(([sql]) => typeof sql === "string" && sql.includes("SET replied_at"))).toHaveLength(1);
  replyQueries("staff", "Different reply", true, false);
  expect((await staffReply(request(reply), params())).status).toBe(409);
  replyQueries("staff", null, false, false);
  expect((await staffReply(request(reply), params())).status).toBe(404);
});

function reviewQueries({ role = "staff", item = true, exchange = true, decision = false, approval = true } = {}) {
  requestRole = role;
  const status = decision ? "resolved" : "pending";
  const resultAt = decision ? deadline : null;
  const result = decision ? { ...staffTrace.response, outcome: "rejected" } : null;
  fakes.query.mockImplementation((statement: string) => {
    if (statement.includes("credential_hash =")) return { rows: [{ ...actor, role }] };
    if (statement.includes("SELECT id, reason")) return {
      rows: item ? [{ id, reason: "illness_review", sources: [], status, createdAt: received }] : [],
    };
    if (statement.includes('AS "conversationId", trace')) return {
      rows: exchange ? [{ question: "Can I get an exception?", conversationId: id, trace: mandatoryReview }] : [],
    };
    if (statement.includes("SELECT e.question")) return { rows: [{
      trace: mandatoryReview, question: "Can I get an exception?", createdAt: received, expiresAt: deadline,
      resultAt, result,
    }] };
    if (statement.includes("SELECT conversation_id")) return { rows: approval ? [{
      conversationId: id, requesterId: id, proposal: { kind: "review", message: "Please contact the center.", sources: [] }, resolution: null,
    }] : [] };
    return { rowCount: 1 };
  });
}

test("only a scoped queue item opens the staff conversation and the recorded decision is attributed", async () => {
  reviewQueries({ role: "parent" });
  expect((await reviewDetail(request(), params())).status).toBe(401);
  reviewQueries({ item: false });
  expect((await reviewDetail(request(), params("bad"))).status).toBe(400);
  expect((await reviewDetail(request(), params())).status).toBe(404);
  reviewQueries({ exchange: false });
  expect((await reviewDetail(request(), params())).status).toBe(404);
  reviewQueries({ approval: false });
  expect(await (await reviewDetail(request(), params())).json()).toMatchObject({ approval: null });
  reviewQueries();
  expect(await (await reviewDetail(request(), params())).json()).toMatchObject({
    approval: { id, draft: "Please contact the center." },
  });
  reviewQueries({ decision: true });
  expect(await (await reviewDetail(request(), params())).json()).toMatchObject({
    approval: null, conversation: { turns: [
      { role: "parent" }, { role: "assistant", response: { outcome: "closed" } }, { role: "staff", author: "Little Oaks staff" },
    ] },
  });
});

test("custom handoff replies are scoped to staff, validated, and saved as human-authored text", async () => {
  const message = "  I checked with the classroom. You can drop the blanket off at noon.  ";
  replyQueries("parent", null, true, true);
  expect((await staffReply(request({ message }), params())).status).toBe(401);
  replyQueries("staff", null, true, true);
  for (const invalid of [{ message: " " }, { message: "x".repeat(2001) }, { message, reply: "follow_up" },
    { message: "Your child has a fever but is cleared to attend today." }]) {
    expect((await staffReply(request(invalid), params())).status).toBe(400);
  }
  expect((await staffReply(request({ message }), params())).status).toBe(200);
  const writes = fakes.query.mock.calls.filter(([sql]) => typeof sql === "string" && sql.includes("SET replied_at"));
  expect(writes).toHaveLength(1);
  expect(writes[0]?.[1]).toContain(message.trim());
});

const stableHost = "demo.desk.test";
const previewHost = "desk-preview.vercel.app";

function hostedProfile(host: string, origin = `https://${host}`) {
  return new NextRequest(`https://${host}/api/demo/profile`, {
    method: "POST", headers: { host, origin, "x-desk-demo-profile": "staff" }, body: JSON.stringify({ role: "staff" }),
  });
}

function hostedEnvironment() {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("VERCEL_PROJECT_ID", "prj_demo_fixture");
  vi.stubEnv("DESK_HOSTED_DEMO_PROJECT_ID", "prj_demo_fixture");
  vi.stubEnv("VERCEL_URL", previewHost);
  vi.stubEnv("DESK_HOSTED_DEMO_STABLE_HOST", stableHost);
  vi.stubEnv("DESK_HOSTED_DEMO_SECRET", "test-hosted-profile-secret-fixture-only");
}

const challenge = () => new Response(null, {
  status: 302, headers: { location: "https://vercel.com/sso-api?fixture=1" },
});

test("both protected Preview origins issue secure scoped cookies and enforce same-origin selection", async () => {
  hostedEnvironment();
  const fetchProbe = vi.fn<(url: string) => Promise<Response>>().mockResolvedValue(challenge());
  vi.stubGlobal("fetch", fetchProbe);
  for (const host of [previewHost, stableHost]) {
    const result = await profile(hostedProfile(host));
    expect(result.status).toBe(200);
    const staffCookie = result.headers.getSetCookie().find(cookie => cookie.startsWith("desk_session_staff="));
    expect(staffCookie).toContain("Path=/demo/staff");
    expect(staffCookie).toContain("Secure");
    expect(staffCookie).toContain("HttpOnly");
  }
  expect((await profile(hostedProfile(previewHost, `https://${stableHost}`))).status).toBe(401);
  expect((await profile(hostedProfile("outside.test"))).status).toBe(503);
  expect(new Set(fetchProbe.mock.calls.map(call => call[0]))).toEqual(new Set([
    `https://${previewHost}/api/health`, `https://${stableHost}/api/health`,
  ]));
});

test("misconfigured or unprotected hosting cannot issue cookies or reuse a profile session", async () => {
  hostedEnvironment();
  const fetchProbe = vi.fn<(url: string) => Promise<Response>>().mockResolvedValue(challenge());
  vi.stubGlobal("fetch", fetchProbe);
  vi.stubEnv("VERCEL_ENV", "production");
  expect((await profile(hostedProfile(previewHost))).status).toBe(503);
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("VERCEL_PROJECT_ID", "prj_wrong");
  expect((await profile(hostedProfile(previewHost))).status).toBe(503);
  expect(fetchProbe).not.toHaveBeenCalled();
  vi.stubEnv("VERCEL_PROJECT_ID", "prj_demo_fixture");
  fetchProbe.mockImplementation(url => Promise.resolve(url.includes(stableHost) ? new Response(null, { status: 200 }) : challenge()));
  const unavailable = await profile(hostedProfile(previewHost));
  expect(unavailable.status).toBe(503);
  expect(unavailable.headers.getSetCookie()).toEqual([]);
  const existing = new NextRequest(`https://${previewHost}/api/demo/hours`, {
    headers: { cookie: `desk_session_staff=${id}`, "x-desk-demo-profile": "staff" },
  });
  expect((await policy(existing)).status).toBe(401);
  expect(fakes.query).not.toHaveBeenCalled();
});
