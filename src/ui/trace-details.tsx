"use client";

import type { ExecutionTrace } from "../contracts/operator.ts";
import { readableLabel } from "./staff-activity.tsx";

export function TraceUsage({ trace }: { trace: ExecutionTrace }) {
  const usage = trace.tokenUsage;
  return <span>Input tokens: {usage?.input ?? "Unavailable"} · Output tokens: {usage?.output ?? "Unavailable"}</span>;
}

export function TraceDetails({ trace, label = "Evidence and execution", showUsage = true }: {
  trace: ExecutionTrace; label?: string; showUsage?: boolean;
}) {
  const { response } = trace;
  return <details className="trace-details">
    <summary>{label}</summary>
    <p>{readableLabel(response.outcome)} · {readableLabel(response.reasonCode)}</p>
    <p>{response.message}</p>
    <p>Trace <code>{trace.id}</code></p>
    <p>Model {trace.modelVersion} · Prompt {trace.promptVersion} · Graph {trace.graphVersion}</p>
    <p>Latency {trace.latencyMs} ms{showUsage && <> · <TraceUsage trace={trace} /></>}</p>
    {response.sources.length === 0 && <p>No sources were recorded.</p>}
    {response.sources.map(source => <div key={`${source.type}:${source.recordId}:${String(source.version)}`}>
      <p>{source.title} · Version {source.version} · Effective {source.effectiveFrom}</p>
      <p className="muted">{readableLabel(source.type)} <code>{source.recordId}</code>
        {source.effectiveUntil && <> · Ends before {source.effectiveUntil}</>}</p>
    </div>)}
    {trace.tools.map((tool, index) => <p key={index}>{tool.name} · {tool.outcome} · {tool.latencyMs} ms</p>)}
    {trace.guardrails.map(guard => <p key={guard.name}>{guard.name} · {guard.passed ? "passed" : "failed"}</p>)}
  </details>;
}
