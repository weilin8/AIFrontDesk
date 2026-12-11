"use client";

import { deskFetch } from "./desk-fetch.ts";
import { useEffect, useState } from "react";
import { agentOutcome } from "../contracts/api.ts";
import { conversationLogDetail, responseFeedPage, type ConversationLogDetail, type ResponseFeedPage } from "../contracts/conversation-log.ts";
import type { ResponseRating } from "../contracts/response-rating.ts";
import { ChatHistory } from "./chat-history.tsx";
import { ReplyInspection } from "./conversation-log-detail.tsx";
import { readableLabel, StaffActivity } from "./staff-activity.tsx";

type FeedItem = ResponseFeedPage["items"][number];
type Filters = { outcome: string; unrated: boolean };

function useResponseFeed() {
  const [filters, setFilters] = useState<Filters>({ outcome: "", unrated: false });
  const [feed, setFeed] = useState<ResponseFeedPage | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  async function load(next: Filters, cursor?: string) {
    setBusy(true);
    setError("");
    setFilters(next);
    if (!cursor) setFeed(null);
    const query = new URLSearchParams();
    if (next.outcome) query.set("outcome", next.outcome);
    if (next.unrated) query.set("unrated", "true");
    if (cursor) query.set("cursor", cursor);
    try {
      const response = await deskFetch(`/api/staff/responses?${query.toString()}`);
      if (!response.ok) throw new Error("Response feed unavailable");
      const page = responseFeedPage.parse(await response.json());
      setFeed(previous => cursor && previous ? { ...page, items: [...previous.items, ...page.items] } : page);
    } catch {
      setError("Responses could not be loaded. Try again.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load({ outcome: "", unrated: false }); }, []);

  function rate(id: string, rating: ResponseRating["rating"]) {
    setFeed(previous => previous && {
      ...previous, items: filters.unrated
        ? previous.items.filter(item => item.id !== id)
        : previous.items.map(item => item.id === id ? { ...item, rating } : item),
    });
  }
  return { filters, feed, busy, error, load, rate };
}

function ResponseList({ log, chosen, select }: {
  log: ReturnType<typeof useResponseFeed>;
  chosen: string | undefined;
  select: (item: FeedItem | null) => void;
}) {
  const { feed, filters, busy, error, load } = log;
  const change = (next: Filters) => { select(null); void load(next); };
  return <div className="desk-list">
    <div className="session-bar"><h2 id="responses-title">Responses</h2>
      <button className="quiet" disabled={busy} onClick={() => { change(filters); }}>Refresh</button>
    </div>
    <div className="list-filters">
      <label>Outcome<select value={filters.outcome} disabled={busy}
        onChange={event => { change({ ...filters, outcome: event.target.value }); }}>
        <option value="">All outcomes</option>
        {agentOutcome.options.map(outcome => <option key={outcome} value={outcome}>{readableLabel(outcome)}</option>)}
      </select></label>
      <label className="checkbox"><input type="checkbox" checked={filters.unrated} disabled={busy}
        onChange={event => { change({ ...filters, unrated: event.target.checked }); }} /> Unrated only</label>
    </div>
    {busy && <p role="status">Loading responses…</p>}
    {error && <p role="alert">{error}</p>}
    {feed?.items.length === 0 && <p>No responses match these filters.</p>}
    {feed?.items.map(item => <button key={item.id} className="desk-row" aria-pressed={chosen === item.id} onClick={() => { select(item); }}>
      <span className="desk-row-meta"><span className="badge">{item.rating ? readableLabel(item.rating) : "Unrated"}</span>
        <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleDateString()}</time></span>
      <strong>{item.question}</strong><span className="row-excerpt">{item.answer}</span>
    </button>)}
    {feed?.nextCursor && <button className="secondary" disabled={busy}
      onClick={() => { void load(filters, feed.nextCursor ?? undefined); }}>Load more responses</button>}
    <details className="desk-activity"><summary>Observed outcomes</summary><StaffActivity showOutcomeTotals /></details>
  </div>;
}

function ResponseDetail({ item, close, openReview, ratingSaved }: {
  item: FeedItem; close: () => void; openReview: (id: string) => void; ratingSaved: (result: ResponseRating) => void;
}) {
  const [detail, setDetail] = useState<ConversationLogDetail | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await deskFetch(`/api/staff/conversations/${item.conversationId}`, { signal: controller.signal });
      if (!response.ok) throw new Error("Response detail unavailable");
      const result = conversationLogDetail.parse(await response.json());
      if (!controller.signal.aborted) setDetail(result);
    }
    void load().catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => { controller.abort(); };
  }, [item.conversationId]);

  const exchange = detail?.exchanges.find(entry => entry.trace.id === item.id);
  return <section className="desk-detail" aria-label="Response detail">
    <button className="quiet mobile-back" onClick={close}>Back to responses</button>
    <div className="detail-heading"><span className="badge">{readableLabel(item.outcome)}</span><h2>{item.question}</h2></div>
    <div className="exchange-preview"><strong>Assistant reply</strong><p>{item.answer}</p></div>
    {error && <p role="alert">Response details could not be loaded. Select this response again to retry.</p>}
    {!detail && !error && <p role="status">Loading response details…</p>}
    {exchange && <ReplyInspection exchange={exchange} conversationId={item.conversationId} openReview={openReview} ratingSaved={ratingSaved} />}
    {detail && <details><summary>Read conversation</summary>
      <ChatHistory turns={detail.conversation.turns} focus={item.id} />
    </details>}
  </section>;
}

export function Responses({ openReview, ratingSaved }: { openReview: (id: string) => void; ratingSaved: () => void }) {
  const log = useResponseFeed();
  const [selected, setSelected] = useState<FeedItem | null>(null);
  const [revision, setRevision] = useState(0);
  function select(item: FeedItem | null) {
    setSelected(item);
    setRevision(previous => previous + 1);
  }

  return <section className="desk-split" data-selected={Boolean(selected)} aria-labelledby="responses-title">
    <ResponseList log={log} chosen={selected?.id} select={select} />
    {selected ? <ResponseDetail key={revision} item={selected} close={() => { select(null); }} openReview={openReview}
      ratingSaved={result => { log.rate(selected.id, result.rating); ratingSaved(); }} />
      : <div className="desk-detail desk-empty">Choose a response to read it and leave feedback.</div>}
  </section>;
}
