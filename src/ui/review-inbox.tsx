"use client";

import { deskFetch } from "./desk-fetch.ts";
import { useEffect, useState } from "react";
import { reviewDetail, reviewsResponse } from "../contracts/operator.ts";
import { ReviewCase, type ReviewDetail } from "./review-case.tsx";
import { readableLabel, StaffActivity } from "./staff-activity.tsx";

type ReviewPage = ReturnType<typeof reviewsResponse.parse>;
type Filter = "pending" | "all";

async function fetchPage(filter: Filter, cursor?: string) {
  const query = new URLSearchParams();
  if (filter === "pending") query.set("status", filter);
  if (cursor) query.set("cursor", cursor);
  const response = await deskFetch(`/api/reviews?${query.toString()}`);
  if (!response.ok) throw new Error("Reviews request failed");
  return reviewsResponse.parse(await response.json());
}

async function fetchDetail(id: string) {
  const response = await deskFetch(`/api/reviews/${id}`);
  if (!response.ok) throw new Error("Review detail request failed");
  return reviewDetail.parse(await response.json());
}

function useInbox(firstReview: string | null) {
  const [page, setPage] = useState<ReviewPage | null>(null);
  const [filter, setFilter] = useState<Filter>("pending");
  const [selected, setSelected] = useState<ReviewDetail | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  async function load(nextFilter: Filter, cursor?: string) {
    setBusy(true);
    setError("");
    setFilter(nextFilter);
    if (!cursor) setSelected(null);
    try {
      const next = await fetchPage(nextFilter, cursor);
      setPage(previous => cursor && previous ? { ...next, items: [...previous.items, ...next.items] } : next);
    } catch {
      setError("The review inbox is unavailable.");
    } finally {
      setBusy(false);
    }
  }

  async function open(id: string) {
    if (selected?.item.id === id) {
      setSelected(null);
      return;
    }
    setSelected(null);
    setBusy(true);
    setError("");
    try {
      setSelected(await fetchDetail(id));
    } catch {
      setError("The conversation could not be opened. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function refreshSelected(id: string) {
    const [detail, next] = await Promise.all([fetchDetail(id), fetchPage(filter)]);
    setSelected(detail);
    if (next.items.some(item => item.id === id)) setPage(next);
    else setPage({ ...next, items: [detail.item, ...next.items] });
  }

  useEffect(() => {
    if (!firstReview) {
      void load("pending");
      return;
    }
    void refreshSelected(firstReview).catch(() => { setError("The linked case could not be opened."); }).finally(() => { setBusy(false); });
  }, [firstReview]);
  return { page, filter, selected, busy, error, load, open, refreshSelected };
}

function receivedAge(createdAt: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(createdAt)) / 60_000));
  if (minutes < 1) return "Just received";
  if (minutes < 60) return `${String(minutes)} min ago`;
  if (minutes < 1440) return `${String(Math.floor(minutes / 60))} hr ago`;
  return `${String(Math.floor(minutes / 1440))} days ago`;
}

export function ReviewInbox({ openKnowledge, firstReview }: { openKnowledge: () => void; firstReview: string | null }) {
  const { page, filter, selected, busy, error, load, open, refreshSelected } = useInbox(firstReview);
  const [activity, setActivity] = useState(0);

  async function changed(id: string) {
    setActivity(revision => revision + 1);
    await refreshSelected(id);
  }

  return <section className="desk-split" aria-labelledby="needs-attention" data-selected={Boolean(selected)}>
    <div className="desk-list">
      <div className="session-bar">
        <h2 id="needs-attention">Needs attention</h2>
        <button className="secondary" disabled={busy} onClick={() => { setActivity(activity + 1); void load(filter); }}>Refresh reviews</button>
      </div>
      <div className="times">
        <label>Show cases <select value={filter} disabled={busy} onChange={event => { void load(event.target.value === "all" ? "all" : "pending"); }}>
          <option value="pending">Open cases</option><option value="all">All cases</option>
        </select></label>
      </div>
      {busy && <p role="status">Updating Needs attention…</p>}
      {error && <p role="alert">{error}</p>}
      {page?.items.length === 0 && <p className="muted">There are no reviews in this workspace.</p>}
      {page?.items.map(item => <article className="review-case" key={item.id}>
        <button className="desk-row" aria-pressed={selected?.item.id === item.id} disabled={busy} onClick={() => { void open(item.id); }}>
          <span className="desk-row-meta"><span className="badge" data-urgent={item.familyWaiting}>
            {item.timeSensitive ? "Time-sensitive family request" : readableLabel(item.reason)} · {readableLabel(item.status)}</span>
            <time dateTime={item.createdAt} title={new Date(item.createdAt).toLocaleString()}>{receivedAge(item.createdAt)}</time>
          </span>
          {item.question && <strong>{item.question}</strong>}
        </button>
      </article>)}
      {page?.nextCursor && <button className="secondary" disabled={busy} onClick={() => { void load(filter, page.nextCursor ?? undefined); }}>
        Load more reviews
      </button>}
      <details className="desk-activity">
        <summary>Workspace activity</summary>
        <StaffActivity key={activity} />
      </details>
    </div>
    <div className="desk-detail">
      {selected ? <>
        <button className="quiet mobile-back" onClick={() => { void open(selected.item.id); }}>Back to cases</button>
        <ReviewCase key={selected.item.id} detail={selected} changed={changed} openKnowledge={openKnowledge} />
      </> : <div className="desk-empty">{busy ? "Loading case…" : "Choose a case to see what the family asked and what you can do next."}</div>}
    </div>
  </section>;
}
