"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import { conversationResponse, type Conversation } from "../contracts/api.ts";
import { ChatHistory } from "./chat-history.tsx";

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

async function post(path: string, payload: unknown) {
  return fetch(path, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
  });
}

type TourDecision = "confirm" | "cancel";

function useChatActions(saved: ReturnType<typeof useSavedConversation>) {
  const { conversation, setConversation, retry } = saved;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function update(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The chat is unavailable. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function send(message: string, sent: () => void) {
    return update(async () => {
      const response = await post("/api/chat", { message, conversationId: conversation?.conversationId });
      if (response.status === 404) {
        sessionStorage.removeItem("desk.conversation");
        setConversation(null);
        throw new Error("The conversation was reset. Send your question again.");
      }
      if (!response.ok) throw new Error("Your question could not be sent. Try again.");
      const updated = conversationResponse.parse(await response.json());
      sessionStorage.setItem("desk.conversation", updated.conversationId);
      setConversation(updated);
      sent();
    });
  }

  function decide(id: string, decision: TourDecision) {
    return update(async () => {
      const response = await post(`/api/approvals/${id}/decision`, { decision });
      if (!response.ok) throw new Error("The tour decision could not be saved. Refresh and try again.");
      retry();
    });
  }

  function askStaff(exchangeId: string) {
    return update(async () => {
      const response = await post(`/api/conversations/${conversation?.conversationId ?? ""}/handoff`, { exchangeId });
      if (!response.ok) throw new Error("The request couldn’t be saved. Refresh and try again.");
      setConversation(conversationResponse.parse(await response.json()));
    });
  }

  return { busy, error, send, decide, askStaff };
}

function canRefreshTurn(turn: Conversation["turns"][number]) {
  return turn.role === "assistant" && (
    turn.handoff === "pending" || turn.handoff === "offered" ||
      turn.response.outcome === "staff_review_pending" || turn.response.outcome === "confirmation_required"
  );
}

function RestoreError({ retry }: { retry: () => void }) {
  return <div>
    <p role="alert">The saved conversation is unavailable.</p>
    <button className="secondary" onClick={retry}>Retry loading conversation</button>
  </div>;
}

function composeStatus(restore: string, busy: boolean) {
  if (restore === "loading") return "Loading your conversation…";
  return busy ? "Waiting for a reply…" : "";
}

export function Chat() {
  const saved = useSavedConversation();
  const { conversation, restore, retry } = saved;
  const { busy, error, send, decide, askStaff } = useChatActions(saved);
  const [message, setMessage] = useState("");
  const canSend = restore === "ready" && !busy && Boolean(message.trim());
  const turns = conversation?.turns ?? [];
  const canRefresh = turns.some(canRefreshTurn);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSend) void send(message, () => { setMessage(""); });
  }

  return <section className="card parent-chat">
    <h2>Chat with the front desk</h2>
    <p className="muted">I’m the AI front desk for Little Oaks, a fictional preschool. Please leave personal information out of the chat.</p>
    <ChatHistory turns={turns} controls={{ disabled: busy || restore !== "ready", decide, askStaff }} />
    {canRefresh && restore === "ready" && <button className="secondary refresh-chat" disabled={busy} onClick={retry}>Refresh request status</button>}
    {restore === "failed" && <RestoreError retry={retry} />}
    <form className="ask-form" onSubmit={submit}>
      <label htmlFor="question">Your question</label>
      <input id="question" value={message} onChange={e => { setMessage(e.target.value); }} placeholder="What are your weekday hours?" maxLength={2000} required />
      <button disabled={!canSend}>{busy ? "Sending…" : "Send"}</button>
      <span role="status">{composeStatus(restore, busy)}</span>
    </form>
    <p role="alert" hidden={!error}>{error}</p>
  </section>;
}
