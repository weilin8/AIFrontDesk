"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import { conversationResponse, demoSessionView, type AgentAnswer, type Conversation } from "../contracts/api.ts";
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

function TourReceipt({ receipt }: { receipt: Extract<AgentAnswer, { outcome: "action_completed" }>["receipt"] }) {
  const date = new Date(receipt.startsAt);
  let appointment: string;
  try {
    appointment = new Intl.DateTimeFormat("en-US", {
      dateStyle: "long", timeStyle: "short", timeZone: receipt.timeZone,
    }).format(date) + ` (${receipt.timeZone})`;
  } catch {
    appointment = `${receipt.startsAt} (UTC)`;
  }

  return <div className="tour-receipt">
    <strong>Simulated tour booking</strong>
    <p><time dateTime={receipt.startsAt}>{appointment}</time></p>
    <p>Booking reference <code>{receipt.bookingId}</code></p>
  </div>;
}

function ChatHistory({ turns }: { turns: Conversation["turns"] }) {
  return <div className="chat-history" role="log" aria-label="Conversation">
    {turns.map((turn, index) => <div className={turn.role} key={index}>
      {turn.role === "parent" ? <p>{turn.message}</p> : <>
        <p>{turn.response.message}</p>
        {turn.response.outcome === "action_completed" && <TourReceipt receipt={turn.response.receipt} />}
        {turn.response.sources.map(source => <details key={`${source.type}:${source.recordId}:${String(source.version)}`}>
          <summary>Source details</summary>
          <p>{source.title} · Version {source.version} · Effective {source.effectiveFrom}</p>
        </details>)}
      </>}
    </div>)}
  </div>;
}

function useSavedConversation() {
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [restore, setRestore] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const id = sessionStorage.getItem("desk.conversation");
      if (id) {
        const response = await fetch(`/api/conversations/${encodeURIComponent(id)}`, { signal: controller.signal });
        controller.signal.throwIfAborted();
        if (response.status === 404) {
          sessionStorage.removeItem("desk.conversation");
          setConversation(null);
        } else {
          if (!response.ok) throw new Error("Conversation request failed");
          const saved = conversationResponse.parse(await response.json());
          controller.signal.throwIfAborted();
          setConversation(saved);
        }
      }
      setRestore("ready");
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setRestore("failed");
    });
    return () => { controller.abort(); };
  }, [attempt]);

  function retry() {
    setRestore("loading");
    setAttempt(previous => previous + 1);
  }
  return { conversation, setConversation, restore, retry };
}

function ConversationStatus({ outcome, restore, sending, retry }: {
  outcome: AgentAnswer["outcome"] | undefined;
  restore: ReturnType<typeof useSavedConversation>["restore"];
  sending: boolean;
  retry: () => void;
}) {
  const pendingMessage = outcome === "staff_review_pending" ? "Waiting for staff review"
    : outcome === "confirmation_required" ? "Waiting for your confirmation" : null;
  return <>
    {pendingMessage && <p className="muted" role="status">{pendingMessage}</p>}
    {pendingMessage && restore === "ready" && <button className="secondary" disabled={sending} onClick={retry}>Refresh request status</button>}
    {restore === "failed" && <div>
      <p role="alert">The saved conversation is unavailable.</p>
      <button className="secondary" onClick={retry}>Retry loading conversation</button>
    </div>}
  </>;
}

function Chat() {
  const { conversation, setConversation, restore, retry } = useSavedConversation();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const canSend = restore === "ready" && !busy && Boolean(message.trim());

  async function send(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSend) return;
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

  const outcome = conversation?.latestResponse?.outcome;
  return <section className="card">
    <h2>Chat with the front desk</h2>
    <p className="muted">You’re chatting with AI in a fictional preschool demo. Leave personal information out of your question.</p>
    <ChatHistory turns={conversation?.turns ?? []} />
    <ConversationStatus outcome={outcome} restore={restore} sending={busy} retry={retry} />
    <form className="ask-form" onSubmit={event => { void send(event); }}>
      <label htmlFor="question">Your question</label>
      <input id="question" value={message} onChange={e => { setMessage(e.target.value); }} placeholder="What are your weekday hours?" maxLength={2000} required />
      <button disabled={!canSend}>{busy ? "Sending…" : "Send"}</button>
      <span role="status">{restore === "loading" && "Loading your conversation…"}{busy && "Waiting for a reply…"}</span>
    </form>
    <p role="alert" hidden={!error}>{error}</p>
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
