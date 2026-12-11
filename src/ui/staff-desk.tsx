"use client";

import { deskFetch } from "./desk-fetch.ts";
import { useState } from "react";
import { Responses } from "./responses.tsx";
import { StaffPresence } from "./office-presence.tsx";
import { ReviewInbox } from "./review-inbox.tsx";
import { KnowledgeCatalog } from "./knowledge-catalog.tsx";

export function StaffDesk() {
  const [knowledgeRecord, setKnowledgeRecord] = useState<string | null>(null);
  const [inboxRevision, setInboxRevision] = useState(0);
  const [targetReview, setTargetReview] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [view, setView] = useState<"Needs attention" | "Knowledge" | "Responses">("Needs attention");
  const [workspaceRevision, setWorkspaceRevision] = useState(0);
  async function reset() {
    setResetting(true);
    try {
      const response = await deskFetch("/api/demo/reset", { method: "POST" });
      if (!response.ok) throw new Error("Reset failed");
      setConfirmReset(false);
      setWorkspaceRevision(revision => revision + 1);
      setKnowledgeRecord(null);
      setTargetReview(null);
      setNotice("Workspace reset.");
    } catch {
      setNotice("The reset could not be completed.");
    } finally {
      setResetting(false);
    }
  }

  return <>
    <div className="staff-shell">
      <aside className="staff-rail">
        <nav aria-label="Staff pages">
          {(["Needs attention", "Knowledge", "Responses"] as const).map(page =>
            <button className="secondary" aria-current={view === page ? "page" : undefined} key={page}
              onClick={() => { setKnowledgeRecord(null); setView(page); }}>{page}</button>)}
        </nav>
        <StaffPresence />
      </aside>
      <div className="staff-content">
        <div hidden={view !== "Needs attention"}>
          <ReviewInbox key={`${String(workspaceRevision)}:${String(inboxRevision)}:${targetReview ?? ""}`} firstReview={targetReview}
            openKnowledge={() => { setKnowledgeRecord("discounts"); setView("Knowledge"); }} />
        </div>
        {view === "Knowledge" && <KnowledgeCatalog key={`${String(workspaceRevision)}:${knowledgeRecord ?? ""}`}
          firstRecord={knowledgeRecord} returnToReview={() => { setKnowledgeRecord(null); setView("Needs attention"); }} />}
        {view === "Responses" && <Responses key={workspaceRevision}
          ratingSaved={() => { setTargetReview(null); setInboxRevision(value => value + 1); }}
          openReview={id => { setTargetReview(id); setView("Needs attention"); }} />}
      </div>
    </div>
    <details className="workspace-tools">
      <summary>Demo workspace settings</summary>
      <h2>Reset demo workspace</h2>
      <p className="muted">Clear this workspace’s conversations, reviews, traces and policy changes.</p>
      {confirmReset ? <div className="times">
        <button disabled={resetting} onClick={() => { void reset(); }}>Confirm reset</button>
        <button className="secondary" disabled={resetting} onClick={() => { setConfirmReset(false); }}>Cancel</button>
      </div> : <button className="secondary" onClick={() => { setConfirmReset(true); }}>Reset workspace</button>}
      <p role="status">{notice}</p>
    </details>
  </>;
}
