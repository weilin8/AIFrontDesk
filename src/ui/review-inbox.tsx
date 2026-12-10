"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { reviewDisposition, reviewReplayResponse, reviewsResponse } from "../contracts/operator.ts";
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
      <button className="secondary" disabled={busy} onClick={() => { void dispose(item.id, "dismissed"); }}>Dismiss</button>
    </div>}
  </details>;
}

type Replay = ReturnType<typeof reviewReplayResponse.parse>;

function approvalBacked(reason: string) {
  return reason === "illness_review" || reason.startsWith("discounts_") || reason.startsWith("menu_");
}

function ReviewActions({ item, busy, replay, decide, runReplay, verify }: {
  item: ReviewItem;
  busy: boolean;
  replay?: Replay;
  decide: (id: string, decision: "approve" | "reject" | "edit", message?: string) => Promise<void>;
  runReplay: (id: string) => Promise<void>;
  verify: (id: string, replayTraceId: string) => Promise<void>;
}) {
  const editable = item.reason === "illness_review"
    ? "Staff reviewed this request. Please follow the published illness policy and contact the center. This is not medical advice or attendance clearance."
    : item.reason.startsWith("discounts_")
      ? "No published sibling discount policy is available yet. Please contact the center for current information."
      : "Staff could not verify the menu. Please contact the center for current backup lunch information.";
  const actionable = item.status === "pending" && approvalBacked(item.reason);
  return <>
    {actionable && <div className="times">
      <button disabled={busy} onClick={() => { void decide(item.id, "approve"); }}>Approve response</button>
      <button className="secondary" disabled={busy} onClick={() => { void decide(item.id, "edit", editable); }}>Approve safe edit</button>
      <button className="secondary" disabled={busy} onClick={() => { void decide(item.id, "reject"); }}>Reject request</button>
      <button className="secondary" disabled={busy} onClick={() => { void runReplay(item.id); }}>Run read-only replay</button>
    </div>}
    {replay && <div>
      <p><strong>Before:</strong> {replay.original.message}</p>
      <p><strong>After:</strong> {replay.replay.message}</p>
      <button disabled={busy} onClick={() => { void verify(item.id, replay.replayTraceId); }}>Verify replay and resolve</button>
    </div>}
  </>;
}

async function reviewPage(cursor?: string) {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  const response = await fetch(`/api/reviews${query}`);
  if (!response.ok) throw new Error("Reviews request failed");
  return reviewsResponse.parse(await response.json());
}

async function postJson(path: string, body: unknown) {
  return fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

async function postDisposition(id: string, status: Disposition, replayTraceId?: string) {
  const response = await postJson(`/api/reviews/${encodeURIComponent(id)}/disposition`, { status, ...(replayTraceId && { replayTraceId }) });
  if (response.status === 409) return null;
  if (!response.ok) throw new Error("Disposition request failed");
  return reviewDisposition.parse(await response.json());
}

async function postDecision(id: string, decision: string, message?: string) {
  const response = await postJson(`/api/approvals/${encodeURIComponent(id)}/decision`, { decision, ...(message && { message }) });
  if (!response.ok) throw new Error("Decision request failed");
}

async function postReplay(id: string) {
  const response = await postJson(`/api/reviews/${encodeURIComponent(id)}/replay`, {});
  if (!response.ok) throw new Error("Replay request failed");
  return reviewReplayResponse.parse(await response.json());
}

interface MutationScope {
  setBusy: (busy: boolean) => void;
  setError: (message: string) => void;
  setNotice: (message: string) => void;
  setPage: Dispatch<SetStateAction<ReviewPage | null>>;
  setReplays: Dispatch<SetStateAction<Record<string, Replay>>>;
  changed: () => void;
}

function useReviewMutations({ setBusy, setError, setNotice, setPage, setReplays, changed }: MutationScope) {
  async function dispose(id: string, status: Disposition, replayTraceId?: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await postDisposition(id, status, replayTraceId);
      if (!result) {
        setError("This review has changed. Refresh reviews and try again.");
        return;
      }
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

  async function decide(id: string, decision: "approve" | "reject" | "edit", message?: string) {
    setBusy(true);
    setError("");
    try {
      await postDecision(id, decision, message);
      setNotice(`Staff decision saved: ${decision}.`);
      changed();
    } catch {
      setError("The staff decision could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function runReplay(id: string) {
    setBusy(true);
    setError("");
    try {
      const replay = await postReplay(id);
      setReplays(current => ({ ...current, [id]: replay }));
      setNotice("Read-only replay completed. Verify the result before resolving.");
    } catch {
      setError("The read-only replay could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  return { dispose, decide, runReplay };
}

export function ReviewInbox({ changed }: { changed: () => void }) {
  const [page, setPage] = useState<ReviewPage | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [replays, setReplays] = useState<Record<string, Replay>>({});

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

  const { dispose, decide, runReplay } = useReviewMutations({ setBusy, setError, setNotice, setPage, setReplays, changed });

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
    {page?.items.map(item => <div key={item.id}>
      <ReviewRow item={item} busy={busy} dispose={dispose} />
      <ReviewActions item={item} busy={busy} replay={replays[item.id]} decide={decide} runReplay={runReplay}
        verify={(id, replayTraceId) => dispose(id, "resolved", replayTraceId)} />
    </div>)}
    {page?.nextCursor && <button className="secondary" disabled={busy} onClick={() => { void load(page.nextCursor ?? undefined); }}>
      Load more reviews
    </button>}
  </section>;
}
