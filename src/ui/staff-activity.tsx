"use client";

import { useEffect, useState } from "react";
import { metricsResponse } from "../contracts/operator.ts";

type Metrics = ReturnType<typeof metricsResponse.parse>;

export function readableLabel(value: string) {
  const words = value.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function ActivityGroup({ title, entries }: { title: string; entries: Metrics["events"] }) {
  if (!entries.length) return null;
  return <section aria-label={title}>
    <h3>{title}</h3>
    <ul>{entries.map(event =>
      <li key={`${event.topic}:${event.outcome}`}>{event.topic} · {readableLabel(event.outcome)} · {event.count}</li>)}</ul>
  </section>;
}

function Activity({ metrics }: { metrics: Metrics }) {
  return <>
    <p>Pending reviews: {metrics.pendingReviews} · Open knowledge gaps: {metrics.openGaps}</p>
    {!metrics.events.length && <p className="muted">There is no recorded activity in this workspace.</p>}
    <ActivityGroup title="Observed activity" entries={metrics.events.filter(event => event.origin === "observed")} />
    <ActivityGroup title="Demo seed activity" entries={metrics.events.filter(event => event.origin === "demo_seed")} />
  </>;
}

export function StaffActivity() {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  async function refresh() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/metrics");
      if (!response.ok) throw new Error("Metrics request failed");
      setMetrics(metricsResponse.parse(await response.json()));
    } catch {
      setError("Workspace activity is unavailable.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  return <section aria-label="Workspace activity">
    <div className="session-bar">
      <h3>Workspace activity</h3>
      <button className="secondary" disabled={busy} onClick={() => { void refresh(); }}>Refresh activity</button>
    </div>
    {busy && <p role="status">Loading workspace activity…</p>}
    {error && <p role="alert">{error}</p>}
    {metrics && <Activity metrics={metrics} />}
  </section>;
}
