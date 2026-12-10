"use client";

import { useState, type SubmitEvent } from "react";
import { staffReplies } from "../contracts/handoff.ts";
import { type reviewDetail, reviewReplayResponse } from "../contracts/operator.ts";
import { ChatHistory } from "./chat-history.tsx";

export type ReviewDetail = ReturnType<typeof reviewDetail.parse>;
type Replay = ReturnType<typeof reviewReplayResponse.parse>;

async function post(path: string, body: unknown) {
  const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error("Review action failed");
  return response;
}

function ReplyForm({ reply, disabled }: { reply: (value: string) => void; disabled: boolean }) {
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("reply");
    if (typeof value === "string") reply(value);
  }

  return <form onSubmit={submit}>
    <label>Staff reply
      <select name="reply" className="reply-options">
        {Object.entries(staffReplies).map(([key, message]) => <option key={key} value={key}>{message}</option>)}
      </select>
    </label>
    <button disabled={disabled}>Send staff reply</button>
  </form>;
}

function ApprovalForm({ approval, decide, disabled }: {
  approval: NonNullable<ReviewDetail["approval"]>;
  decide: (decision: string, message?: string) => void;
  disabled: boolean;
}) {
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = new FormData(event.currentTarget).get("edit");
    if (typeof message === "string") decide("edit", message);
  }

  return <>
    <p>{approval.draft}</p>
    <div className="times">
      <button disabled={disabled} onClick={() => { decide("approve"); }}>Approve response</button>
      <button disabled={disabled} className="secondary" onClick={() => { decide("reject"); }}>Reject request</button>
    </div>
    <form onSubmit={submit}>
      <label htmlFor={`edit-${approval.id}`}>Reviewed response</label>
      <textarea id={`edit-${approval.id}`} name="edit" rows={3} maxLength={2000} defaultValue={approval.allowedEdit} required />
      <button className="secondary" disabled={disabled}>Approve safe edit</button>
    </form>
  </>;
}

function useCaseActions(id: string, changed: (id: string) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [replay, setReplay] = useState<Replay | null>(null);

  function mutate(path: string, body: unknown, message: string) {
    void run(async () => {
      await post(path, body);
      setNotice(message);
      await changed(id);
    });
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch {
      setError("This action could not be completed. Check the response or refresh the case and try again.");
    } finally {
      setBusy(false);
    }
  }

  function runReplay() {
    void run(async () => {
      const response = await post(`/api/reviews/${id}/replay`, {});
      setReplay(reviewReplayResponse.parse(await response.json()));
      setNotice("Read-only replay completed.");
    });
  }

  return { busy, error, notice, replay, runReplay, mutate };
}

function Evidence({ trace }: { trace: ReviewDetail["trace"] }) {
  return <details>
    <summary>Evidence and execution</summary>
    <p>{trace.response.outcome} · {trace.response.reasonCode}</p>
    <p>{trace.response.message}</p>
    {trace.response.sources.length === 0 && <p>No sources were recorded.</p>}
    {trace.response.sources.map((source, index) => <p key={index}>
      {source.title} · Version {source.version} · Effective {source.effectiveFrom}
    </p>)}
    <p>Model {trace.modelVersion} · Prompt {trace.promptVersion} · Graph {trace.graphVersion} · {trace.latencyMs} ms</p>
    {trace.tools.map((tool, index) => <p key={index}>{tool.name} · {tool.outcome} · {tool.latencyMs} ms</p>)}
    {trace.guardrails.map(guard => <p key={guard.name}>{guard.name} · {guard.passed ? "passed" : "failed"}</p>)}
  </details>;
}

export function ReviewCase({ detail, changed, openKnowledge }: {
  detail: ReviewDetail;
  changed: (id: string) => Promise<void>;
  openKnowledge: () => void;
}) {
  const { item, trace, conversation, approval, canReply } = detail;
  const { busy, error, notice, replay, runReplay, mutate } = useCaseActions(item.id, changed);
  const pending = item.status === "pending";
  const gap = item.reason.startsWith("discounts_");
  const canDismiss = pending && !approval;
  const base = `/api/reviews/${item.id}`;

  function dispose(status: "resolved" | "dismissed", replayTraceId?: string) {
    mutate(`${base}/disposition`, { status, replayTraceId }, `Review ${status}.`);
  }

  return <>
    <ChatHistory turns={conversation.turns} focus={item.id} />
    <Evidence trace={trace} />
    {approval && <ApprovalForm approval={approval} disabled={busy} decide={(decision, message) => {
      mutate(`/api/approvals/${approval.id}/decision`, { decision, message }, `Staff decision saved: ${decision}.`);
    }} />}
    {canReply && <ReplyForm disabled={busy} reply={reply => { mutate(`${base}/reply`, { reply }, "Staff reply sent."); }} />}
    <CaseControls {...{ pending, gap, canDismiss, canReply, busy, openKnowledge, runReplay, dispose }} />
    {replay && <ReplayResult replay={replay} pending={pending} busy={busy} resolve={() => { dispose("resolved", replay.replayTraceId); }} />}
    {error && <p role="alert">{error}</p>}
    <p role="status">{notice}</p>
  </>;
}

function CaseControls({ pending, gap, canDismiss, canReply, busy, openKnowledge, runReplay, dispose }: {
  pending: boolean; gap: boolean; canDismiss: boolean; canReply: boolean; busy: boolean;
  openKnowledge: () => void; runReplay: () => void; dispose: (status: "resolved" | "dismissed") => void;
}) {
  return <div className="times">
    {gap && <button className="secondary" onClick={openKnowledge}>Edit sibling discount policy</button>}
    {pending && gap && <button className="secondary" disabled={busy} onClick={runReplay}>Run read-only replay</button>}
    {canDismiss && canReply && !gap && <button className="secondary" disabled={busy} onClick={() => { dispose("resolved"); }}>Resolve</button>}
    {canDismiss && <button className="secondary" disabled={busy} onClick={() => { dispose("dismissed"); }}>Dismiss</button>}
  </div>;
}

function ReplayResult({ replay, pending, busy, resolve }: { replay: Replay; pending: boolean; busy: boolean; resolve: () => void }) {
  return <div>
    <p><strong>Before:</strong> {replay.original.message}</p>
    <p><strong>After:</strong> {replay.replay.message}</p>
    {replay.replay.sources.map(source => <p key={source.recordId}>
      {source.title} · Version {source.version} · Effective {source.effectiveFrom}
    </p>)}
    {pending && replay.replay.outcome === "answered" && <button disabled={busy} onClick={resolve}>Verify replay and resolve</button>}
  </div>;
}
