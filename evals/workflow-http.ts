import { setTimeout } from "node:timers/promises";
import { conversationResponse, type Conversation } from "../src/contracts/api.ts";
import { traceResponse, type ExecutionTrace } from "../src/contracts/operator.ts";
import { explicitlyRequestsStaff } from "../src/application/staff-handoff.ts";
import { assessParentSafety } from "../src/domain/safety/parent-request.ts";

function recordedTrace(traces: ExecutionTrace[], exchangeId: string, response: NonNullable<Conversation["latestResponse"]>) {
  const trace = traces.find(item => item.id === exchangeId);
  if (!trace || trace.response.message !== response.message || trace.response.outcome !== response.outcome) {
    throw new Error("Parent response and original exchange trace differ");
  }
  return trace;
}

export function workflowClient(endpoint: string, interval: number) {
  let nextChat = 0;
  async function request(path: string, cookie = "", body?: unknown, expectedStatus = 200) {
    const response = await fetch(new URL(path, endpoint), {
      method: body === undefined ? "GET" : "POST",
      headers: { cookie, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(35_000),
      redirect: "error",
    });
    if (response.status !== expectedStatus) throw new Error(`Workflow endpoint returned HTTP ${String(response.status)}, expected ${String(expectedStatus)}: ${path.split("/").slice(0, 3).join("/")}`);
    return response;
  }

  async function signIn(accessCode: string) {
    const response = await request("/api/demo/session", "", { accessCode });
    const cookie = response.headers.getSetCookie()[0]?.split(";")[0];
    if (!cookie) throw new Error("Sign-in did not return a session");
    return cookie;
  }

  async function waitForProvider() {
    await setTimeout(Math.max(0, nextChat - performance.now()));
    nextChat = performance.now() + interval;
  }

  async function chat(question: string, parent: string, staff: string, history?: Conversation) {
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
