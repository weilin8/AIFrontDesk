"use client";

import { useEffect, useState } from "react";
import { agentOutcome } from "../contracts/api.ts";
import { conversationLogDetail, conversationLogPage, type ConversationLogDetail, type ConversationLogPage } from "../contracts/conversation-log.ts";
import { LogConversation } from "./conversation-log-detail.tsx";
import { readableLabel, StaffActivity } from "./staff-activity.tsx";

const path = "/api/staff/conversations";

function useConversationLog() {
  const [page, setPage] = useState<ConversationLogPage | null>(null);
  const [outcome, setOutcome] = useState("");
  const [detail, setDetail] = useState<ConversationLogDetail | null>(null);
  const [detailRevision, setDetailRevision] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  async function load(filter: string, cursor?: string) {
    setOutcome(filter);
    setBusy(true);
    setError("");
    if (!cursor) setPage(null);
    try {
      const query = new URLSearchParams();
      if (filter) query.set("outcome", filter);
      if (cursor) query.set("cursor", cursor);
      const response = await fetch(`${path}?${query.toString()}`);
      if (!response.ok) throw new Error("Conversation list request failed");
      const next = conversationLogPage.parse(await response.json());
      setPage(previous => cursor && previous ? { ...next, items: [...previous.items, ...next.items] } : next);
    } catch {
      setError("The conversation log is unavailable. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function open(id: string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${path}/${id}`);
      if (!response.ok) throw new Error("Conversation request failed");
      setDetail(conversationLogDetail.parse(await response.json()));
      setDetailRevision(revision => revision + 1);
    } catch {
      setError("The conversation could not be opened. Try again.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load(""); }, []);
  return { page, outcome, detail, detailRevision, busy, error, load, open, close: () => { setDetail(null); setError(""); } };
}

function ConversationList({ log }: { log: ReturnType<typeof useConversationLog> }) {
  const { page, outcome, busy, load, open } = log;
  return <>
    <div className="times">
      <label>Latest original outcome
        <select value={outcome} disabled={busy} onChange={event => { void load(event.target.value); }}>
          <option value="">All outcomes</option>
          {agentOutcome.options.map(option => <option key={option} value={option}>{readableLabel(option)}</option>)}
        </select>
      </label>
      <button className="secondary" disabled={busy} onClick={() => { void load(outcome); }}>Refresh conversations</button>
    </div>
    {page?.items.length === 0 && <p>No conversations match this view.</p>}
    {page?.items.map(item => <article className="review-case" key={item.id}>
      <button className="secondary conversation-preview" disabled={busy} onClick={() => { void open(item.id); }}>
        {item.firstQuestion ?? "Conversation without saved turns"}
      </button>
      <p className="muted">{item.latestOutcome && readableLabel(item.latestOutcome)}
        {item.lastTurnAt && <> · <time dateTime={item.lastTurnAt}>{new Date(item.lastTurnAt).toLocaleString()}</time></>}</p>
    </article>)}
    {page?.nextCursor && <button className="secondary" disabled={busy}
      onClick={() => { void load(outcome, page.nextCursor ?? undefined); }}>Load more conversations</button>}
  </>;
}

export function ConversationLog({ openReview, ratingSaved }: { openReview: (id: string) => void; ratingSaved: () => void }) {
  const log = useConversationLog();
  const { detail, detailRevision, busy, error, open, close } = log;
  return <section className="card" aria-labelledby="conversation-log">
    <h2 id="conversation-log">Conversation log</h2>
    {!detail && <StaffActivity showOutcomeTotals />}
    {busy && <p role="status">Loading conversations…</p>}
    {error && <p role="alert">{error}</p>}
    {detail
      ? <LogConversation key={detailRevision} {...{ detail, busy, close, openReview, ratingSaved }}
        refresh={() => { void open(detail.conversation.conversationId); }} />
      : <ConversationList log={log} />}
  </section>;
}
