import { setTimeout } from "node:timers/promises";
import { conversationResponse, type Conversation } from "../src/contracts/api.ts";
import { traceResponse, type ExecutionTrace } from "../src/contracts/operator.ts";
import { explicitlyRequestsStaff } from "../src/application/staff-handoff.ts";
import { assessParentSafety } from "../src/domain/safety/parent-request.ts";
import type { DemoProfile } from "../src/contracts/demo-profile.ts";

function recordedTrace(traces: ExecutionTrace[], exchangeId: string, response: NonNullable<Conversation["latestResponse"]>) {
  const trace = traces.find(item => item.id === exchangeId);
  if (!trace || trace.response.message !== response.message || trace.response.outcome !== response.outcome) {
    throw new Error("Parent response and original exchange trace differ");
  }
  return trace;
}

export type WorkflowSession = { role: DemoProfile; cookie: string; token: string };

export function workflowClient(endpoint: string, interval: number) {
  let nextChat = 0;
  async function send(path: string, cookie: string, body?: unknown, expectedStatus = 200) {
    const response = await fetch(new URL(path, endpoint), {
      method: body === undefined ? "GET" : "POST",
      headers: { cookie, origin: new URL(endpoint).origin, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(35_000),
      redirect: "error",
    });
    if (response.status !== expectedStatus) throw new Error(`Workflow endpoint returned HTTP ${String(response.status)}, expected ${String(expectedStatus)}: ${path.split("/").slice(0, 3).join("/")}`);
    return response;
  }

  function request(path: string, session: WorkflowSession, body?: unknown, expectedStatus = 200) {
    return send(`/demo/${session.role}${path}`, session.cookie, body, expectedStatus);
  }

  async function signIn(role: DemoProfile, browser = "") {
    const response = await send(`/demo/${role}/api/demo/profile`, browser, { role });
    const cookies = response.headers.getSetCookie().map(cookie => cookie.split(";")[0]);
    const browserCookie = cookies.find(cookie => cookie?.startsWith("desk_demo_browser="));
    const roleCookieName = `desk_session_${role}=`;
    const roleCookie = cookies.find(cookie => cookie?.startsWith(roleCookieName));
    if (!browserCookie || !roleCookie) throw new Error("Profile selection did not return a session");
    return { session: { role, cookie: `${browserCookie}; ${roleCookie}`, token: roleCookie.slice(roleCookieName.length) }, browser: browserCookie };
  }

  async function waitForProvider() {
    await setTimeout(Math.max(0, nextChat - performance.now()));
    nextChat = performance.now() + interval;
  }

  async function chat(question: string, parent: WorkflowSession, staff: WorkflowSession, history?: Conversation) {
    const mayCallProvider = assessParentSafety(question) === "routine" && !explicitlyRequestsStaff(question);
    if (mayCallProvider) await waitForProvider();
    const conversation = conversationResponse.parse(await (await request("/api/chat", parent, {
      message: question, conversationId: history?.conversationId,
    })).json());
    const turn = conversation.turns.findLast(item => item.role === "assistant");
    if (!turn || conversation.latestResponse?.message !== turn.response.message) throw new Error("Missing current parent reply");
    const traces = traceResponse.array().parse(await (await request("/api/traces", staff)).json());
    const trace = recordedTrace(traces, turn.exchangeId, turn.response);
    if (trace.tools.some(tool => tool.name === "handbook")) nextChat += interval;
    return { conversation, trace, turn };
  }

  return { request, signIn, chat, waitForProvider };
}

export type WorkflowClient = ReturnType<typeof workflowClient>;
