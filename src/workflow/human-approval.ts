import { Annotation, Command, END, START, StateGraph, interrupt } from "@langchain/langgraph";
import type { BaseCheckpointSaver } from "@langchain/langgraph-checkpoint";
import type { ApprovalCheckpoint, ApprovalRecord } from "../application/human-approval.ts";
import { approvalCheckpointState, approvalResolution, type ApprovalResolution } from "../contracts/human-approval.ts";
import type { RequestContext } from "../domain/request-context.ts";

const ApprovalState = Annotation.Root({
  fingerprint: Annotation<string>(),
  resolution: Annotation<ApprovalResolution>(),
});

export function awaitHumanApproval({ fingerprint }: { fingerprint: string }) {
  const resolution: unknown = interrupt({ fingerprint });
  return { resolution: approvalResolution.parse(resolution) };
}

function approvalGraph(checkpointer: BaseCheckpointSaver) {
  return new StateGraph(ApprovalState)
    .addNode("awaitHuman", awaitHumanApproval)
    .addEdge(START, "awaitHuman")
    .addEdge("awaitHuman", END)
    .compile({ checkpointer });
}

function config(context: RequestContext, approval: ApprovalRecord) {
  return { configurable: {
    thread_id: `${context.workspaceId}:${context.centerId}:${context.conversationId}:${approval.id}`,
  }, durability: "sync" as const };
}

function sameResolution(stored: ApprovalResolution, requested: ApprovalResolution) {
  return stored.actorId === requested.actorId && stored.status === requested.status &&
    JSON.stringify(stored.decision) === JSON.stringify(requested.decision);
}

export function approvalCheckpoint(saver: BaseCheckpointSaver): ApprovalCheckpoint {
  const graph = approvalGraph(saver);
  return {
    async pause(context, approval) {
      const thread = config(context, approval);
      const snapshot = await graph.getState(thread);
      const values = approvalCheckpointState.parse(snapshot.values);
      if (values.fingerprint !== undefined) {
        return values.fingerprint === approval.fingerprint && snapshot.next.includes("awaitHuman");
      }
      await graph.invoke({ fingerprint: approval.fingerprint }, thread);
      return true;
    },
    async resume(context, approval, resolution) {
      const thread = config(context, approval);
      const snapshot = await graph.getState(thread);
      const values = approvalCheckpointState.parse(snapshot.values);
      if (values.fingerprint !== approval.fingerprint) return false;
      if (values.resolution) return sameResolution(values.resolution, resolution);
      if (!snapshot.next.includes("awaitHuman")) return false;
      await graph.invoke(new Command({ resume: resolution }), thread);
      return true;
    },
  };
}
