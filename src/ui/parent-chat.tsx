"use client";

import { deskFetch } from "./desk-fetch.ts";
import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { conversationResponse, type Conversation } from "../contracts/api.ts";
import { ChatHistory } from "./chat-history.tsx";
import { PresenceLabel, useParentPresence } from "./office-presence.tsx";

function useSavedConversation() {
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [restore, setRestore] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const id = sessionStorage.getItem("desk.conversation");
      if (id) {
        const response = await deskFetch(`/api/conversations/${encodeURIComponent(id)}`, { signal: controller.signal });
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
  return deskFetch(path, {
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

function usePendingUpdates(conversation: Conversation | null, setConversation: (value: Conversation) => void, enabled: boolean) {
  const id = conversation?.conversationId;
  const pending = conversation?.turns.some(turn => turn.role === "assistant" &&
    (turn.handoff === "pending" || turn.response.outcome === "staff_review_pending"));
  useEffect(() => {
    if (!id || !pending || !enabled) return;
    const controller = new AbortController();
    async function refresh(conversationId: string) {
      if (document.hidden) return;
      try {
        const response = await deskFetch(`/api/conversations/${conversationId}`, { signal: controller.signal });
        if (response.ok) {
          const next = conversationResponse.parse(await response.json());
          if (!controller.signal.aborted) setConversation(next);
        }
      } catch {
        return;
      }
    }
    const onVisible = () => { void refresh(id); };
    const timer = window.setInterval(onVisible, 4000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, id, pending, setConversation]);
}

function canRefreshTurn(turn: Conversation["turns"][number]) {
  return turn.role === "assistant" && (
    turn.handoff === "pending" ||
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

function ChatHeading({ availability }: { availability?: "online" | "away" }) {
  return <>
      <header className="chat-heading">
        <h1>Little Oaks office</h1>
        <p>AI assistant and school staff</p>
      </header>
      <div className="parent-presence" role="status" data-status={availability}>
        <PresenceLabel status={availability} />
        <span>{availability === "online" ? "You may hear back sooner." : availability === "away" ? "Replies may take longer until staff return." : ""}</span>
      </div>
  </>;
}

function useThreadScroll(turnCount: number) {
  const thread = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  useEffect(() => {
    if (thread.current && followLatest.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [turnCount]);
  function trackScroll() {
    const current = thread.current;
    if (current) followLatest.current = current.scrollHeight - current.scrollTop - current.clientHeight < 64;
  }
  return { thread, trackScroll, followLatest };
}

export function Chat() {
  const saved = useSavedConversation();
  const { conversation, restore, retry } = saved;
  const { busy, error, send, decide, askStaff } = useChatActions(saved);
  const [message, setMessage] = useState("");
  const availability = useParentPresence();
  usePendingUpdates(conversation, saved.setConversation, !busy && restore === "ready");
  const blocked = busy || restore !== "ready";
  const canSend = !blocked && Boolean(message.trim());
  const turns = conversation?.turns ?? [];
  const canRefresh = turns.some(canRefreshTurn);
  const { thread, trackScroll, followLatest } = useThreadScroll(turns.length);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSend) void send(message, () => { followLatest.current = true; setMessage(""); });
  }

  return <section className="parent-chat">
    <ChatHeading availability={availability} />
    <div className="parent-thread" ref={thread} onScroll={trackScroll}>
      <ChatHistory turns={turns} greeting="Hi! I’m the Little Oaks AI assistant. How can I help?"
        controls={{ disabled: blocked, decide, askStaff, availability }} />
      {canRefresh && restore === "ready" && <button className="secondary refresh-chat" disabled={busy} onClick={retry}>Refresh request status</button>}
      {restore === "failed" && <RestoreError retry={retry} />}
    </div>
    <form className="ask-form" onSubmit={submit}>
      <label className="visually-hidden" htmlFor="question">Your question</label>
      <input id="question" value={message} onChange={e => { setMessage(e.target.value); }} placeholder="Message Little Oaks" maxLength={2000} required />
      <button disabled={!canSend}>{busy ? "Sending…" : "Send"}</button>
      <span role="status">{composeStatus(restore, busy)}</span>
    </form>
    <p className="privacy-note">Please leave personal information out of this fictional demo.</p>
    <p role="alert" hidden={!error}>{error}</p>
  </section>;
}
