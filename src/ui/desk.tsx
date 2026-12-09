"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import { conversationResponse, demoSessionView, type Conversation } from "../contracts/api.ts";
import { StaffDesk } from "./staff-desk.tsx";

async function session(request?: RequestInit) {
  const response = await fetch("/api/demo/session", request);
  const data: unknown = response.ok ? await response.json() : null;
  return demoSessionView.safeParse(data).data?.role ?? null;
}

function SignIn({ onSignedIn }: { onSignedIn: (role: "parent" | "staff") => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessCode = new FormData(event.currentTarget).get("code");
    setBusy(true);
    setError("");
    try {
      const role = await session({
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accessCode }),
      });
      if (role) onSignedIn(role);
      else setError("Check the demo access code and try again.");
    } catch {
      setError("The demo is unavailable. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return <form className="card" onSubmit={event => { void submit(event); }}>
    <h2>Open your demo workspace</h2>
    <label htmlFor="code">Demo access code</label>
    <input id="code" name="code" type="password" autoComplete="off" required />
    <button disabled={busy}>{busy ? "Opening…" : "Open workspace"}</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}

function ChatHistory({ turns }: { turns: Conversation["turns"] }) {
  return <div className="chat-history" role="log" aria-label="Conversation">
      {turns.map((turn, index) => <div className={turn.role} key={index}>
        {turn.role === "parent" ? <p>{turn.message}</p> : <>
          <p>{turn.response.message}</p>
          {turn.response.sources.map(source => <details key={source.recordId}>
            <summary>Source details</summary>
            <p>{source.title} · Version {source.version} · Effective {source.effectiveFrom}</p>
          </details>)}
        </>}
      </div>)}
    </div>;
}

function Chat() {
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const id = sessionStorage.getItem("desk.conversation");
    if (!id) return;
    const controller = new AbortController();
    void fetch(`/api/conversations/${encodeURIComponent(id)}`, { signal: controller.signal })
      .then(async response => {
        if (response.status === 404) sessionStorage.removeItem("desk.conversation");
        if (response.ok) setConversation(conversationResponse.parse(await response.json()));
      }).catch(() => {
        if (!controller.signal.aborted) setError("The saved conversation is unavailable.");
      });
    return () => { controller.abort(); };
  }, []);

  async function send(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/chat", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, conversationId: conversation?.conversationId }),
      });
      if (response.status === 404) {
        sessionStorage.removeItem("desk.conversation");
        setConversation(null);
        throw new Error("The conversation was reset. Send your question again.");
      }
      if (!response.ok) throw new Error("Your question could not be sent. Try again.");
      const updated = conversationResponse.parse(await response.json());
      sessionStorage.setItem("desk.conversation", updated.conversationId);
      setConversation(updated);
      setMessage("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The chat is unavailable.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="card">
    <h2>Ask about weekday hours</h2>
    <p className="muted">You’re chatting with AI in a fictional preschool demo. Leave personal information out of your question.</p>
    <ChatHistory turns={conversation?.turns ?? []} />
    <form className="ask-form" onSubmit={event => { void send(event); }}>
      <label htmlFor="question">Your question</label>
      <input id="question" value={message} onChange={e => { setMessage(e.target.value); }} placeholder="What are your weekday hours?" maxLength={2000} required />
      <button disabled={busy || !message.trim()}>{busy ? "Looking up hours…" : "Send"}</button>
      <span role="status">{busy && "Looking up the published policy."}</span>
    </form>
    {error && <p role="alert">{error}</p>}
  </section>;
}

export function Desk() {
  const [role, setRole] = useState<"parent" | "staff" | null>(null);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    let active = true;
    void session().then(value => { if (active) setRole(value); }).catch(() => undefined)
      .finally(() => { if (active) setChecked(true); });
    return () => { active = false; };
  }, []);

  async function signOut() {
    const response = await fetch("/api/demo/session", { method: "DELETE" });
    if (!response.ok) return;
    sessionStorage.removeItem("desk.conversation");
    setRole(null);
  }

  if (!checked) return <p role="status">Opening your workspace…</p>;
  if (!role) return <SignIn onSignedIn={setRole} />;
  return <>
    <nav className="session-bar" aria-label="Workspace">
      <span>{role === "staff" ? "Staff workspace" : "Parent workspace"}</span>
      <button className="secondary" onClick={() => { void signOut(); }}>Sign out</button>
    </nav>
    {role === "staff" ? <StaffDesk /> : <Chat />}
  </>;
}
