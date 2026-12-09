"use client";

import { useEffect, useState } from "react";
import { reviewDisposition, reviewsResponse } from "../contracts/operator.ts";
import { readableLabel } from "./staff-activity.tsx";

type ReviewPage = ReturnType<typeof reviewsResponse.parse>;
type ReviewItem = ReviewPage["items"][number];
type Disposition = ReturnType<typeof reviewDisposition.parse>["status"];

function ReviewRow({ item, busy, dispose }: {
  item: ReviewItem;
  busy: boolean;
  dispose: (id: string, status: Disposition) => Promise<void>;
}) {
  return <details>
    <summary>{readableLabel(item.reason)} · {readableLabel(item.status)}</summary>
    <p>Received <time dateTime={item.createdAt}>{item.createdAt.slice(0, 10)}</time> · Trace <code>{item.traceId}</code></p>
    {item.sources.length === 0 && <p className="muted">No sources were recorded.</p>}
    {item.sources.map(source => <p key={`${source.type}:${source.recordId}:${String(source.version)}`}>
      {source.title} · Version {source.version} · Effective {source.effectiveFrom}
    </p>)}
    {item.status === "pending" && <div className="times">
      <button disabled={busy} onClick={() => { void dispose(item.id, "resolved"); }}>Mark resolved</button>
      <button className="secondary" disabled={busy} onClick={() => { void dispose(item.id, "dismissed"); }}>Dismiss</button>
    </div>}
  </details>;
}

async function reviewPage(cursor?: string) {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  const response = await fetch(`/api/reviews${query}`);
  if (!response.ok) throw new Error("Reviews request failed");
  return reviewsResponse.parse(await response.json());
}

export function ReviewInbox({ changed }: { changed: () => void }) {
  const [page, setPage] = useState<ReviewPage | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load(cursor?: string) {
    setBusy(true);
    setError("");
    try {
      const next = await reviewPage(cursor);
      setPage(previous => cursor && previous ? { ...next, items: [...previous.items, ...next.items] } : next);
    } catch {
      setError("The review inbox is unavailable.");
    } finally {
      setBusy(false);
    }
  }

  async function dispose(id: string, status: Disposition) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/reviews/${encodeURIComponent(id)}/disposition`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }),
      });
      if (response.status === 409) {
        setError("This review has changed. Refresh reviews and try again.");
        return;
      }
      if (!response.ok) throw new Error("Disposition request failed");
      const result = reviewDisposition.parse(await response.json());
      setPage(previous => previous && {
        ...previous,
        items: previous.items.map(item => item.id === id ? { ...item, status: result.status } : item),
      });
      setNotice(`Review ${result.status}.`);
      changed();
    } catch {
      setError("The review could not be updated. Try again.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load(); }, []);

  return <section className="card">
    <div className="session-bar">
      <h2>Review inbox</h2>
      <button className="secondary" disabled={busy} onClick={() => { void load(); }}>Refresh reviews</button>
    </div>
    <p className="muted">Resolve or dismiss items after reviewing them. These updates organize the inbox.</p>
    <p role="status">{busy ? "Updating review inbox…" : notice}</p>
    {error && <p role="alert">{error}</p>}
    {page?.items.length === 0 && <p className="muted">There are no reviews in this workspace.</p>}
    {page?.items.map(item => <ReviewRow key={item.id} item={item} busy={busy} dispose={dispose} />)}
    {page?.nextCursor && <button className="secondary" disabled={busy} onClick={() => { void load(page.nextCursor ?? undefined); }}>
      Load more reviews
    </button>}
  </section>;
}
