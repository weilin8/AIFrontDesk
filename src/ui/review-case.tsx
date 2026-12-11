"use client";

import { deskFetch } from "./desk-fetch.ts";
import { useState, type SubmitEvent } from "react";
import { followUpReply, staffReplies, staffReplyAllowed, type StaffFollowUp, type StaffReply, type StaffReplyChoice } from "../contracts/handoff.ts";
import { type reviewDetail, reviewReplayResponse } from "../contracts/operator.ts";
import { ChatHistory } from "./chat-history.tsx";
import { RatingAttribution } from "./response-rating.tsx";
import { TraceDetails } from "./trace-details.tsx";

export type ReviewDetail = ReturnType<typeof reviewDetail.parse>;
type Replay = ReturnType<typeof reviewReplayResponse.parse>;

async function post(path: string, body: unknown) {
  const response = await deskFetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error("Review action failed");
  return response;
}

const replyLabels: Record<keyof typeof staffReplies, string> = {
  follow_up: "Office follow-up",
  policy_gap: "No published policy",
  admissions: "Admissions and tours",
  lunch_confirmed: "Backup lunch set aside",
  blanket_dropoff_confirmed: "Blanket drop-off confirmed",
};

function ReplyForm({ reply, disabled, followUp }: {
  reply: (value: StaffReply) => void; disabled: boolean; followUp?: StaffFollowUp;
}) {
  const [choice, setChoice] = useState<StaffReplyChoice | "custom">("follow_up");
  const [message, setMessage] = useState("");
  const sendDisabled = disabled || (choice === "custom" && !message.trim());

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sendDisabled) return;
    reply(choice === "custom" ? { message: message.trim() } : { reply: choice });
  }

  return <form className="staff-reply" onSubmit={submit}>
    <label>Reply in this conversation
      <select name="reply" className="reply-options" value={choice} disabled={disabled} onChange={event => { setChoice(event.target.value as StaffReplyChoice | "custom"); }}>
        {(Object.keys(replyLabels) as StaffReplyChoice[]).filter(key => staffReplyAllowed(key, followUp))
          .map(key => <option key={key} value={key}>{replyLabels[key]}</option>)}
        <option value="custom">Write a custom reply</option>
      </select>
    </label>
    {followUp && choice === followUpReply[followUp] && <p>Send this confirmation after checking with the classroom.</p>}
    {choice === "custom" ? <label>Custom message
      <textarea value={message} onChange={event => { setMessage(event.target.value); }} rows={4} maxLength={2000} required disabled={disabled} />
    </label> : <p className="exchange-preview">{staffReplies[choice]}</p>}
    <div className="reply-actions"><span className="muted">Visible to the parent</span><button disabled={sendDisabled}>Send staff reply</button></div>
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
    <CaseContext detail={detail} />
    {item.feedback && <RatingAttribution rating={item.feedback} />}
    {approval && <ApprovalForm approval={approval} disabled={busy} decide={(decision, message) => {
      mutate(`/api/approvals/${approval.id}/decision`, { decision, message }, `Staff decision saved: ${decision}.`);
    }} />}
    {canReply && <ReplyForm disabled={busy} followUp={"staffFollowUp" in trace.response ? trace.response.staffFollowUp : undefined}
      reply={reply => { mutate(`${base}/reply`, reply, "Staff reply sent."); }} />}
    <CaseControls {...{ pending, gap, canDismiss, canResolve: canReply || item.reason === "response_feedback", busy, openKnowledge, runReplay, dispose }} />
    {replay && <ReplayResult replay={replay} pending={pending} busy={busy} resolve={() => { dispose("resolved", replay.replayTraceId); }} />}
    <details>
      <summary>Read conversation</summary>
      <ChatHistory turns={conversation.turns} focus={item.id} />
    </details>
    <TraceDetails trace={trace} />
    {error && <p role="alert">{error}</p>}
    <p role="status">{notice}</p>
  </>;
}

function CaseControls({ pending, gap, canDismiss, canResolve, busy, openKnowledge, runReplay, dispose }: {
  pending: boolean; gap: boolean; canDismiss: boolean; canResolve: boolean; busy: boolean;
  openKnowledge: () => void; runReplay: () => void; dispose: (status: "resolved" | "dismissed") => void;
}) {
  return <div className="times">
    {gap && <button className="secondary" onClick={openKnowledge}>Edit sibling discount policy</button>}
    {pending && gap && <button className="secondary" disabled={busy} onClick={runReplay}>Run read-only replay</button>}
    {canDismiss && canResolve && !gap && <button className="secondary" disabled={busy} onClick={() => { dispose("resolved"); }}>Resolve</button>}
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

function CaseContext({ detail }: { detail: ReviewDetail }) {
  const { item, conversation, trace } = detail;
  const question = conversation.turns.find(turn => turn.role === "parent" && turn.exchangeId === item.id);
  const familyRequest = item.reason === "parent_handoff" || ("staffFollowUp" in trace.response && trace.response.staffFollowUp);
  return <>
    <div className="detail-heading"><span className="badge">{familyRequest ? "Family request" : "Response review"}</span>
      <h2>{question?.role === "parent" ? question.message : "Review this response"}</h2>
    </div>
    <div className="exchange-preview"><strong>Assistant reply</strong><p>{trace.response.message}</p></div>
  </>;
}
