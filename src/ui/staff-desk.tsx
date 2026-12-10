"use client";

import { useEffect, useState } from "react";
import { traceResponse, type ExecutionTrace } from "../contracts/operator.ts";
import { ReviewInbox } from "./review-inbox.tsx";
import { KnowledgeCatalog } from "./knowledge-catalog.tsx";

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

export function StaffDesk() {
  const [knowledgeRecord, setKnowledgeRecord] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [view, setView] = useState<"Needs attention" | "Knowledge" | "Conversation log">("Needs attention");
  const [workspaceRevision, setWorkspaceRevision] = useState(0);
  async function reset() {
    setResetting(true);
    try {
      const response = await fetch("/api/demo/reset", { method: "POST" });
      if (!response.ok) throw new Error("Reset failed");
      setConfirmReset(false);
      setWorkspaceRevision(revision => revision + 1);
      setKnowledgeRecord(null);
      setNotice("Workspace reset.");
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
          onClick={() => { setKnowledgeRecord(null); setView(page); }}>{page}</button>)}
    </nav>
    <div hidden={view !== "Needs attention"}><ReviewInbox key={workspaceRevision}
      openKnowledge={() => { setKnowledgeRecord("discounts"); setView("Knowledge"); }} /></div>
    {view === "Knowledge" && <KnowledgeCatalog key={`${String(workspaceRevision)}:${knowledgeRecord ?? ""}`}
      firstRecord={knowledgeRecord} returnToReview={() => { setKnowledgeRecord(null); setView("Needs attention"); }} />}
    {view === "Conversation log" && <TraceList key={workspaceRevision} /> }
    <section className="card">
      <h2>Reset demo workspace</h2>
      <p className="muted">Clear this workspace’s conversations, reviews, traces and policy changes.</p>
      {confirmReset ? <div className="times">
        <button disabled={resetting} onClick={() => { void reset(); }}>Confirm reset</button>
        <button className="secondary" disabled={resetting} onClick={() => { setConfirmReset(false); }}>Cancel</button>
      </div> : <button className="secondary" onClick={() => { setConfirmReset(true); }}>Reset workspace</button>}
      <p role="status">{notice}</p>
    </section>
  </>;
}
