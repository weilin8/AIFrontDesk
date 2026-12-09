import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type { BaseCheckpointSaver } from "@langchain/langgraph-checkpoint";
import { questionForModel } from "../domain/safety/demo-question.ts";
import type { DemoSession } from "../domain/demo-session.ts";
import type { ExecutionTrace } from "../contracts/operator.ts";
import { searchHours, type HoursPolicyReader } from "../application/hours-policy.ts";
import { graphVersion, hoursAnswer, promptVersion, unsupportedQuestion } from "../application/hours-question.ts";
import type { HoursIntent, HoursModel } from "../application/hours-question.ts";

const State = Annotation.Root({
  intent: Annotation<HoursIntent | null>(),
  trace: Annotation<ExecutionTrace>(),
});

function centerDate(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

interface RunHours {
  question: string;
  id: string;
  session: DemoSession;
  model: HoursModel;
  policy: HoursPolicyReader;
  clock: { now(): Date; milliseconds(): number };
  checkpointer: BaseCheckpointSaver;
}

async function answer({ policy, session, clock }: RunHours, question: string | null, intent: HoursIntent | null) {
  const tools: ExecutionTrace["tools"] = [];
  if (intent?.route !== "policy_search") {
    return { response: hoursAnswer(null, question && !intent ? "provider_unavailable" : "unsupported"), tools, validated: true };
  }
  const start = clock.milliseconds();
  const instant = clock.now();
  const result = await searchHours(policy, session, centerDate(instant, session.timezone), instant.toISOString());
  const source = result.sources[0];
  const datum = result.status === "ok" ? result.data[0] : undefined;
  const record = source && datum ? { body: datum.body, source } : null;
  const response = hoursAnswer(record, "missing_policy");
  const validated = !record || response.outcome === "answered";
  tools.push({ name: "policySearch", outcome: result.status, latencyMs: clock.milliseconds() - start });
  return { response, tools, validated };
}

export async function runHours(deps: RunHours) {
  const { model, clock, session, checkpointer, id } = deps;
  const question = questionForModel(deps.question);
  const start = clock.milliseconds();
  const graph = new StateGraph(State)
    .addNode("classify", async () => {
      try {
        return { intent: question ? await model.classify(question) : null };
      } catch {
        return { intent: null };
      }
    })
    .addNode("answer", async ({ intent }) => {
      const { response, tools, validated } = await answer(deps, question, intent);
      return { trace: {
        id, graphVersion, promptVersion, modelVersion: intent?.modelVersion ?? (question ? model.version : "not_invoked"),
        response, latencyMs: clock.milliseconds() - start, tokenUsage: intent?.tokenUsage ?? null, tools,
        guardrails: [{ name: "structured_hours_evidence", passed: validated }],
      } };
    })
    .addEdge(START, "classify").addEdge("classify", "answer").addEdge("answer", END)
    .compile({ checkpointer });
  const result = await graph.invoke({}, { configurable: { thread_id: `${session.workspaceId}:${session.centerId}:${id}` }, durability: "sync" });
  return { trace: result.trace, question: question ?? unsupportedQuestion };
}
