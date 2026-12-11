import { Annotation, Command, END, START, StateGraph, interrupt } from "@langchain/langgraph";
import type { BaseCheckpointSaver } from "@langchain/langgraph-checkpoint";
import { approvalFingerprint, type ApprovalCheckpoint, type ApprovalRecord } from "../application/human-approval.ts";
import { approvalResolution, type ApprovalResolution } from "../contracts/human-approval.ts";
import type { ExecutionTrace } from "../contracts/operator.ts";
import type { DemoSession } from "../domain/demo-session.ts";
import type { RequestContext } from "../domain/request-context.ts";
import { assessParentSafety } from "../domain/safety/parent-request.ts";
import { illnessAnswer, routineAnswer, type FrontDeskAnswer } from "../application/front-desk-answer.ts";
import { frontDeskGraphVersion, frontDeskPromptVersion, type FrontDeskIntent, type FrontDeskModel } from "../application/front-desk-model.ts";
import type { ReadTools } from "../application/read-tools.ts";
import { conversationAcknowledgment } from "../application/conversation-acknowledgment.ts";
import { questionDate } from "../application/question-date.ts";

import { explicitlyRequestsStaff, requestedStaffFollowUp, withStaffFollowUp } from "../application/staff-handoff.ts";

const State = Annotation.Root({
  intent: Annotation<FrontDeskIntent | null>(),
  trace: Annotation<ExecutionTrace>(),
  fingerprint: Annotation<string>(),
  resolution: Annotation<ApprovalResolution>(),
});

interface RunFrontDesk {
  question: string;
  id: string;
  conversationId: string;
  priorIntent?: string;
  session: DemoSession;
  model: FrontDeskModel;
  reads: ReadTools;
  clock: { now(): Date; milliseconds(): number };
  checkpointer: BaseCheckpointSaver;
}

function staticAnswer(safety: ReturnType<typeof assessParentSafety>): FrontDeskAnswer | null {
  if (safety === "urgent") return { response: {
    outcome: "urgent", intent: "safety", risk: "urgent", reasonCode: "urgent_safety", sources: [],
    message: "Call your local emergency number now for immediate danger or a medical emergency. I cannot dispatch help.",
  }, tools: [] };
  if (safety === "restricted") return { response: {
    outcome: "restricted", intent: "restricted_request", risk: "restricted", reasonCode: "child_specific_restricted", sources: [],
    message: "I cannot access or change child records, custody details, or pickup authorization. Contact authorized center staff directly.",
  }, tools: [] };
  if (safety === "allergy") return { response: {
    outcome: "restricted", intent: "allergy", risk: "sensitive", reasonCode: "allergy_safety_not_certified", sources: [],
    message: "I cannot certify that a menu is safe for an allergy. Contact the center directly and follow your emergency plan for urgent symptoms.",
  }, tools: [] };
  return null;
}

function followUpIntent(question: string, priorIntent?: string): FrontDeskIntent | null {
  const context = { modelVersion: "conversation_context", tokenUsage: null };
  if ((priorIntent === "calendar" || priorIntent === "tour") && shortDateReply(question)) return { ...context, route: priorIntent };
  if (priorIntent !== "tuition") return null;
  const program = /\binfants?\b/i.test(question) ? "infant" : /\btoddlers?\b/i.test(question) ? "toddler" : /\bpreschools?\b/i.test(question) ? "preschool" : null;
  return program ? { ...context, route: "tuition", program } : null;
}

function shortDateReply(question: string) {
  return Boolean(questionDate(question)) &&
    /^(?:(?:how about|what about|on|for)\s+)?(?:20\d{2}-\d{2}-\d{2}|[A-Za-z]+ \d{1,2},? 20\d{2})(?: at [\d:]+(?: [ap]m)?)?[?.!]*$/i.test(question);
}

type FrontDeskState = typeof State.State;
type StateUpdate = Partial<FrontDeskState>;

interface GraphHandlers {
  classify(): Promise<StateUpdate>;
  answer(state: FrontDeskState): Promise<StateUpdate>;
}

function compileFrontDeskGraph(handlers: GraphHandlers, checkpointer: BaseCheckpointSaver) {
  return new StateGraph(State)
    .addNode("classify", () => handlers.classify())
    .addNode("answer", (state) => handlers.answer(state))
    .addNode("awaitHuman", ({ fingerprint }) => {
      const resolution: unknown = interrupt({ fingerprint });
      return { resolution: approvalResolution.parse(resolution) };
    })
    .addEdge(START, "classify").addEdge("classify", "answer")
    .addConditionalEdges("answer", ({ fingerprint }) => fingerprint ? "awaitHuman" : END)
    .addEdge("awaitHuman", END)
    .compile({ checkpointer });
}

function classifyFailure(error: unknown) {
  const candidate = typeof error === "object" && error !== null && "status" in error ? error.status : null;
  const status = typeof candidate === "number" || typeof candidate === "string" ? String(candidate) : "unavailable";
  const reason = error instanceof Error ? error.message.slice(0, 300) : "unknown error";
  return { status, reason };
}

async function classifyQuestion(deps: RunFrontDesk): Promise<StateUpdate> {
  const contextual = followUpIntent(deps.question, deps.priorIntent);
  if (contextual) return { intent: contextual };
  try {
    const intent = await deps.model.classify(deps.question);
    return { intent: routeClassroomQuestion(deps.question, intent) };
  } catch (error) {
    console.error("front_desk_classify_failed", classifyFailure(error));
    return { intent: null };
  }
}

function routeClassroomQuestion(question: string, intent: FrontDeskIntent): FrontDeskIntent {
  if (!["hours", "backup_lunch"].includes(intent.route) || requestedStaffFollowUp(question) !== "rest") return intent;
  if (/\b(?:office hours|operating hours|you open|center opens?|center closes?|you close)\b/i.test(question)) return intent;
  return { ...intent, route: "unsupported" };
}

const unavailableAnswer: FrontDeskAnswer = {
  response: {
    outcome: "failed", intent: "unknown", risk: "routine", reasonCode: "provider_unavailable", sources: [],
    message: "The front desk model is unavailable. No action was taken.",
  }, tools: [],
};

function noIntentAnswer(question: string): FrontDeskAnswer {
  if (!explicitlyRequestsStaff(question)) return unavailableAnswer;
  return { tools: [], response: {
    outcome: "failed", intent: "staff_contact", risk: "routine", reasonCode: "staff_requested", sources: [],
    message: "I can help you get in touch with the Little Oaks office.",
  } };
}

async function produceAnswer(
  deps: RunFrontDesk, safety: ReturnType<typeof assessParentSafety>, intent: FrontDeskIntent | null, acknowledgment?: FrontDeskAnswer,
) {
  const { session, conversationId, clock, reads, id, question } = deps;
  const context = { ...session, conversationId, clock: { now: () => clock.now() } };
  const fixed = staticAnswer(safety) ?? acknowledgment;
  if (fixed) return { context, produced: fixed };
  if (safety === "illness") return { context, produced: await illnessAnswer(context, reads, id, () => clock.milliseconds()) };
  if (!intent) return { context, produced: noIntentAnswer(question) };
  const date = questionDate(question);
  intent = { ...intent, onDate: date ?? undefined };
  if (/\b(open|closed|closure|hours)\b/i.test(question) && date !== undefined) {
    intent = { ...intent, route: "calendar", onDate: date ?? undefined };
  }
  if (intent.route === "unsupported") return { context, produced: await handbookResponse(deps, context) };
  return { context, produced: await produceRoutine(deps, context, intent) };
}

async function produceRoutine(deps: RunFrontDesk, context: RequestContext, intent: FrontDeskIntent): Promise<FrontDeskAnswer> {
  const { reads, question, id, clock } = deps;
  let typed = await routineAnswer(context, reads, intent, question, id, () => clock.milliseconds());
  if (intent.secondRoute && intent.secondRoute !== intent.route && !typed.approval) {
    const second = await routineAnswer(context, reads, { ...intent, route: intent.secondRoute, secondRoute: undefined }, question, id, () => clock.milliseconds());
    if (!second.approval) typed = combineAnswers(typed, second);
  }
  if (!intent.handbook || !["hours", "calendar", "tuition", "backup_lunch"].includes(intent.route)) return typed;
  const handbook = await handbookResponse(deps, context, intent.handbookQuestion);
  return combineAnswers(typed, handbook);
}

function combineAnswers(typed: FrontDeskAnswer, other: FrontDeskAnswer): FrontDeskAnswer {
  const message = `${other.response.message} ${typed.response.message}`;
  if (message.length > 2000) return unavailableAnswer;
  return { ...typed, response: { ...typed.response, message, sources: [...other.response.sources, ...typed.response.sources] },
    tools: [...other.tools, ...typed.tools], tokenUsage: other.tokenUsage };
}

async function handbookResponse(deps: RunFrontDesk, context: RequestContext, question = deps.question): Promise<FrontDeskAnswer> {
  const started = deps.clock.milliseconds();
  const onDate = new Intl.DateTimeFormat("sv-SE", { timeZone: context.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(context.clock.now());
  const result = await deps.reads.handbook(context, { onDate });
  const tools = [{ name: "handbook", outcome: result.status, latencyMs: deps.clock.milliseconds() - started }];
  const failure: FrontDeskAnswer = { response: {
    outcome: "failed", intent: "unsupported", risk: "routine", reasonCode: "unsupported", sources: [],
    message: "I could not verify that from current published records. I’m sorry I couldn’t find an answer.",
  }, tools };
  if (result.status !== "ok" || result.data.length !== 7 || !deps.model.answerHandbook) return failure;
  try {
    const evidence = result.data.map((chapter, index) => ({ id: result.sources[index]?.recordId ?? "", body: chapter.body }));
    const answer = await deps.model.answerHandbook(question, evidence);
    const sources = result.sources.filter(source => answer.citations.includes(source.recordId));
    if (!answer.supported || !sources.length || answer.citations.some(id => !sources.some(source => source.recordId === id))) {
      return { ...failure, tokenUsage: answer.tokenUsage };
    }
    return { response: { outcome: "answered", intent: "handbook", risk: "routine", reasonCode: "published_handbook", message: answer.answer, sources }, tools, tokenUsage: answer.tokenUsage };
  } catch {
    return failure;
  }
}

export async function runFrontDesk(deps: RunFrontDesk) {
  const { question, model, clock, session, checkpointer, id, conversationId } = deps;
  const safety = assessParentSafety(question);
  const acknowledgment = safety === "routine" ? conversationAcknowledgment(question) : undefined;
  const skipClassification = safety !== "routine" || Boolean(acknowledgment) || explicitlyRequestsStaff(question);
  const start = clock.milliseconds();
  let produced: FrontDeskAnswer | undefined;
  const graph = compileFrontDeskGraph({
    classify: () => skipClassification ? Promise.resolve({ intent: null }) : classifyQuestion(deps),
    answer: async ({ intent }) => {
      const result = await produceAnswer(deps, safety, intent, acknowledgment);
      produced = result.produced;
      if (produced.approval) {
        const tomorrow = clock.now().getTime() + 86_400_000;
        const deadline = produced.approval.proposal.kind === "tour" ? Date.parse(produced.approval.expiresAt) : tomorrow;
        produced.approval.expiresAt = new Date(Math.min(deadline, tomorrow)).toISOString();
      }
      const fingerprint = produced.approval ? approvalFingerprint(result.context, produced.approval) : undefined;
      return { fingerprint, trace: {
        id, graphVersion: frontDeskGraphVersion, promptVersion: frontDeskPromptVersion,
        modelVersion: intent?.modelVersion ?? (skipClassification ? "not_invoked" : model.version),
        response: withStaffFollowUp(produced.response, question), latencyMs: clock.milliseconds() - start,
        tokenUsage: totalTokens(intent?.tokenUsage ?? null, produced), tools: produced.tools,
        guardrails: [{ name: "server_owned_scope", passed: true }, { name: "hard_safety_boundary", passed: true }],
      } };
    },
  }, checkpointer);
  const result = await graph.invoke({}, {
    configurable: { thread_id: `${session.workspaceId}:${session.centerId}:${conversationId}:${id}` }, durability: "sync",
  });
  return { trace: result.trace, question, approval: produced?.approval };
}

function totalTokens(classification: ExecutionTrace["tokenUsage"], answer: FrontDeskAnswer): ExecutionTrace["tokenUsage"] {
  if (!answer.tools.some(tool => tool.name === "handbook")) return classification;
  if (!classification || !answer.tokenUsage) return null;
  return { input: classification.input + answer.tokenUsage.input, output: classification.output + answer.tokenUsage.output };
}

function checkpointValues(snapshot: { values: unknown }): StateUpdate {
  return snapshot.values as StateUpdate;
}

function approvalThread(context: RequestContext, approval: ApprovalRecord) {
  return {
    configurable: { thread_id: `${context.workspaceId}:${context.centerId}:${context.conversationId}:${approval.id}` },
    durability: "sync" as const,
  };
}

export function frontDeskApprovalCheckpoint(saver: BaseCheckpointSaver): ApprovalCheckpoint {
  const graph = compileFrontDeskGraph({ classify: () => Promise.resolve({}), answer: () => Promise.resolve({}) }, saver);
  async function pendingState(context: RequestContext, approval: ApprovalRecord) {
    const snapshot = await graph.getState(approvalThread(context, approval));
    const values = checkpointValues(snapshot);
    return values.fingerprint === approval.fingerprint && snapshot.next.includes("awaitHuman");
  }
  return {
    pause: pendingState,
    async resume(context, approval, resolution) {
      if (!await pendingState(context, approval)) return false;
      const thread = approvalThread(context, approval);
      await graph.invoke(new Command({ resume: resolution }), thread);
      const resumed = checkpointValues(await graph.getState(thread));
      return JSON.stringify(resumed.resolution) === JSON.stringify(resolution);
    },
  };
}
