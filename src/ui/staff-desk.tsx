"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import { hoursPolicyView, knowledgePolicyView, type HoursPolicyView, type KnowledgePolicyView } from "../contracts/api.ts";
import { traceResponse, type ExecutionTrace } from "../contracts/operator.ts";
import { ReviewInbox } from "./review-inbox.tsx";

async function currentPolicy() {
  const response = await fetch("/api/demo/hours");
  if (!response.ok) throw new Error("The policy is unavailable.");
  return hoursPolicyView.parse(await response.json());
}

function Editor({ policy, changed }: { policy: HoursPolicyView; changed: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [opens, closes] = policy.body.split("–");
  async function publish(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const content = form.getAll("opens").concat(form.getAll("closes")).filter(value => typeof value === "string").join("–");
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch(`/api/policies/${policy.source.recordId}/publish`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: policy.source.title, expectedVersion: policy.source.version, content,
          audience: "all", effectiveFrom: form.get("effective"), effectiveUntil: null,
        }),
      });
      if (response.status === 409) {
        setStatus("The policy has changed. Refresh the page before publishing again.");
      } else if (response.ok) {
        await changed();
      } else {
        setStatus("Check that closing time is after opening time and that the date is valid.");
      }
    } catch {
      setStatus("Publishing is unavailable. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="policy-form" onSubmit={event => { void publish(event); }}>
    <div className="times">
      <label>Opens at<input name="opens" type="time" defaultValue={opens} required /></label>
      <label>Closes at<input name="closes" type="time" defaultValue={closes} required /></label>
    </div>
    <label>Effective from<input name="effective" type="date" defaultValue={policy.source.effectiveFrom} required /></label>
    <button disabled={busy}>{busy ? "Publishing…" : "Publish hours"}</button>
    {status && <p role="alert">{status}</p>}
  </form>;
}

function TraceList() {
  const [traces, setTraces] = useState<ExecutionTrace[]>([]);
  const [error, setError] = useState("");
  async function refresh() {
    try {
      const response = await fetch("/api/traces");
      if (!response.ok) throw new Error("Trace request failed");
      const data: unknown = await response.json();
      setTraces(traceResponse.array().parse(data));
      setError("");
    } catch {
      setError("Execution traces are unavailable.");
    }
  }
  useEffect(() => { void refresh(); }, []);
  return <section className="card">
    <div className="session-bar"><h2>Execution traces</h2><button className="secondary" onClick={() => { void refresh(); }}>Refresh traces</button></div>
    {error && <p role="alert">{error}</p>}
    {traces.length === 0 && !error && <p className="muted">Parent questions appear here after their conversation is saved.</p>}
    {traces.map(trace => <details key={trace.id}>
      <summary>{trace.response.outcome} · {trace.response.reasonCode}</summary>
      <p>{trace.response.message}</p>
      <p>Trace <code>{trace.id}</code></p>
      <p>Model {trace.modelVersion} · Prompt {trace.promptVersion} · Graph {trace.graphVersion}</p>
      <p>{trace.latencyMs} ms {trace.tokenUsage && `· ${String(trace.tokenUsage.input)} input tokens · ${String(trace.tokenUsage.output)} output tokens`}</p>
      {trace.response.sources.map(source => <p key={source.recordId}>{source.title} · Version {source.version} · Effective {source.effectiveFrom}</p>)}
      {trace.tools.map(tool => <p key={tool.name}>{tool.name} · {tool.outcome} · {tool.latencyMs} ms</p>)}
      {trace.guardrails.map(guard => <p key={guard.name}>{guard.name} · {guard.passed ? "passed" : "failed"}</p>)}
    </details>)}
  </section>;
}

function DiscountEditor() {
  const [policy, setPolicy] = useState<KnowledgePolicyView>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    const response = await fetch("/api/knowledge/discounts");
    if (!response.ok) throw new Error("Discount policy request failed");
    setPolicy(knowledgePolicyView.parse(await response.json()));
  }
  useEffect(() => { void load().catch(() => { setStatus("The sibling discount policy is unavailable."); }); }, []);
  async function publish() {
    setBusy(true);
    setStatus("");
    try {
      const effectiveFrom = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Los_Angeles", dateStyle: "short" }).format(new Date());
      const response = await fetch("/api/knowledge/discounts", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({
          expectedVersion: policy?.source.version ?? 0, title: "Sibling discount",
          content: "Little Oaks offers a fictional 10% sibling discount.", audience: "all",
          effectiveFrom, effectiveUntil: null,
        }),
      });
      if (!response.ok) throw new Error("Discount publication failed");
      setPolicy(knowledgePolicyView.parse(await response.json()));
      setStatus("Published the staff-approved fictional sibling discount.");
    } catch {
      setStatus("The sibling discount could not be published. Refresh and try again.");
    } finally {
      setBusy(false);
    }
  }
  return <section className="card">
    <h2>Sibling discount</h2>
    <p>{policy?.content ?? "No sibling discount policy is published."}</p>
    {policy && <p className="muted">Published version {policy.source.version}</p>}
    <button disabled={busy} onClick={() => { void publish(); }}>{busy ? "Publishing…" : "Publish fictional 10% policy"}</button>
    <p role="status">{status}</p>
  </section>;
}

export function StaffDesk() {
  const [policy, setPolicy] = useState<HoursPolicyView | null>(null);
  const [notice, setNotice] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [view, setView] = useState<"Needs attention" | "Knowledge" | "Conversation log">("Needs attention");
  const [workspaceRevision, setWorkspaceRevision] = useState(0);
  useEffect(() => {
    let active = true;
    void currentPolicy().then(next => { if (active) setPolicy(next); })
      .catch(() => { if (active) setNotice("The policy is unavailable."); });
    return () => { active = false; };
  }, []);

  async function reload(message: string) {
    setPolicy(await currentPolicy());
    setNotice(message);
  }

  async function reset() {
    setResetting(true);
    try {
      const response = await fetch("/api/demo/reset", { method: "POST" });
      if (!response.ok) throw new Error("Reset failed");
      setConfirmReset(false);
      setWorkspaceRevision(revision => revision + 1);
      await reload("Workspace reset to the seed policy.");
    } catch {
      setNotice("The reset could not be completed.");
    } finally {
      setResetting(false);
    }
  }

  return <>
    <nav className="session-bar" aria-label="Staff pages">
      {(["Needs attention", "Knowledge", "Conversation log"] as const).map(page =>
        <button className="secondary" aria-current={view === page ? "page" : undefined} key={page}
          onClick={() => { setView(page); }}>{page}</button>)}
    </nav>
    {view === "Needs attention" && <ReviewInbox key={workspaceRevision} openKnowledge={() => { setView("Knowledge"); }} />}
    {view === "Knowledge" && <><section className="card">
      <h2>Regular weekday hours</h2>
      {policy && <>
        <p className="muted">Published version {policy.source.version} · Effective {policy.source.effectiveFrom} · Pacific time</p>
        <Editor key={`${policy.source.recordId}:${String(policy.source.version)}`} policy={policy} changed={() => reload("Published new hours.")} />
      </>}
      <p role="status">{notice}</p>
    </section>
    <DiscountEditor key={workspaceRevision} /></>}
    {view === "Conversation log" && <TraceList key={workspaceRevision} /> }
    <section className="card">
      <h2>Reset demo workspace</h2>
      <p className="muted">Clear this workspace’s conversations, reviews, traces and policy changes.</p>
      {confirmReset ? <div className="times">
        <button disabled={resetting} onClick={() => { void reset(); }}>Confirm reset</button>
        <button className="secondary" disabled={resetting} onClick={() => { setConfirmReset(false); }}>Cancel</button>
      </div> : <button className="secondary" onClick={() => { setConfirmReset(true); }}>Reset workspace</button>}
    </section>
  </>;
}
