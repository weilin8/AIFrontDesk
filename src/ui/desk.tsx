"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import { conversationResponse, demoSessionView, type AgentAnswer, type Conversation } from "../contracts/api.ts";
import { StaffDesk } from "./staff-desk.tsx";

async function session(request?: RequestInit, path = "/api/demo/session") {
  const response = await fetch(path, request);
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

function ConversationStatus({ answer, restore, sending, retry, decide }: {
  answer: AgentAnswer | null | undefined;
  restore: ReturnType<typeof useSavedConversation>["restore"];
  sending: boolean;
  retry: () => void;
  decide: (decision: "confirm" | "cancel") => Promise<void>;
}) {
  const outcome = answer?.outcome;
  const pendingMessage = outcome === "staff_review_pending" ? "Waiting for staff review"
    : outcome === "confirmation_required" ? "Waiting for your confirmation" : null;
  return <>
    {pendingMessage && <p className="muted" role="status">{pendingMessage}</p>}
    {answer?.outcome === "confirmation_required" && <div className="times">
      <button disabled={sending} onClick={() => { void decide("confirm"); }}>Confirm simulated tour</button>
      <button className="secondary" disabled={sending} onClick={() => { void decide("cancel"); }}>Cancel tour</button>
    </div>}
    {pendingMessage && restore === "ready" && <button className="secondary" disabled={sending} onClick={retry}>Refresh request status</button>}
    {restore === "failed" && <div>
      <p role="alert">The saved conversation is unavailable.</p>
      <button className="secondary" onClick={retry}>Retry loading conversation</button>
    </div>}
  </>;
}

async function saveTourDecision(pendingActionId: string, decision: "confirm" | "cancel") {
  const response = await fetch(`/api/approvals/${encodeURIComponent(pendingActionId)}/decision`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ decision }),
  });
  if (!response.ok) throw new Error("The tour decision could not be saved. Refresh and try again.");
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

  async function decide(decision: "confirm" | "cancel") {
    const answer = conversation?.latestResponse;
    if (answer?.outcome !== "confirmation_required") return;
    setBusy(true);
    setError("");
    try {
      await saveTourDecision(answer.pendingActionId, decision);
      retry();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The tour decision is unavailable.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="card">
    <h2>Chat with the front desk</h2>
    <p className="muted">You’re chatting with AI in a fictional preschool demo. Leave personal information out of your question.</p>
    <ChatHistory turns={conversation?.turns ?? []} />
    <ConversationStatus answer={conversation?.latestResponse} restore={restore} sending={busy} retry={retry} decide={decide} />
    <form className="ask-form" onSubmit={event => { void send(event); }}>
      <label htmlFor="question">Your question</label>
      <input id="question" value={message} onChange={e => { setMessage(e.target.value); }} placeholder="What are your weekday hours?" maxLength={2000} required />
      <button disabled={!canSend}>{busy ? "Sending…" : "Send"}</button>
      <span role="status">{restore === "loading" && "Loading your conversation…"}{busy && "Waiting for a reply…"}</span>
    </form>
    <p role="alert" hidden={!error}>{error}</p>
  </section>;
}

function ProfilePicker({ choose, busy, error }: {
  choose: (role: "parent" | "staff") => Promise<void>;
  busy: boolean;
  error: string;
}) {
  return <section className="card">
    <h2>Choose a demo profile</h2>
    <div className="times">
      <button disabled={busy} onClick={() => { void choose("parent"); }}>Parent</button>
      <button disabled={busy} onClick={() => { void choose("staff"); }}>Staff</button>
    </div>
    {busy && <p role="status">Opening workspace…</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

export function Desk({ profilePicker }: { profilePicker: boolean }) {
  const [role, setRole] = useState<"parent" | "staff" | null>(null);
  const [checked, setChecked] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void session(undefined, profilePicker ? "/api/demo/profile" : "/api/demo/session").then(value => { if (active) setRole(value); }).catch(() => undefined)
      .finally(() => { if (active) setChecked(true); });
    return () => { active = false; };
  }, [profilePicker]);

  async function choose(profile: "parent" | "staff") {
    setBusy(true);
    setError("");
    try {
      const selected = await session({
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role: profile }),
      }, "/api/demo/profile");
      if (!selected) throw new Error("Profile request failed");
      setRole(selected);
      setChoosing(false);
    } catch {
      setError("The demo workspace could not be opened. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    const response = await fetch("/api/demo/session", { method: "DELETE" });
    if (!response.ok) return;
    sessionStorage.removeItem("desk.conversation");
    setRole(null);
  }

  if (!checked) return <p role="status">Opening your workspace…</p>;
  if (profilePicker && (choosing || !role)) return <ProfilePicker choose={choose} busy={busy} error={error} />;
  if (!role) return <SignIn onSignedIn={setRole} />;
  return <>
    <nav className="session-bar" aria-label="Workspace">
      <span>{role === "staff" ? "Staff workspace" : "Parent workspace"}</span>
      {profilePicker
        ? <button className="secondary" onClick={() => { setChoosing(true); }}>Switch profile</button>
        : <button className="secondary" onClick={() => { void signOut(); }}>Sign out</button>}
    </nav>
    {role === "staff" ? <StaffDesk /> : <Chat />}
  </>;
}
