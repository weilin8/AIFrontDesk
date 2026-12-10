"use client";

import type { Conversation, ParentAnswer } from "../contracts/api.ts";
import { deskPhone } from "../contracts/handoff.ts";

type Turn = Conversation["turns"][number];
type AssistantTurn = Extract<Turn, { role: "assistant" }>;

interface ParentControls {
  disabled: boolean;
  availability?: "online" | "away";
  decide(id: string, decision: "confirm" | "cancel"): Promise<void>;
  askStaff(id: string): Promise<void>;
}

function TourReceipt({ receipt }: { receipt: Extract<ParentAnswer, { outcome: "action_completed" }>["receipt"] }) {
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

function OfficeContact() {
  return <a href={`tel:${deskPhone}`}>Call the center office at (202) 555-0100 (fictional)</a>;
}

const messages = {
  pending: "The office has your message. We’ll reply here.",
  replied: "Staff replied. This request is complete.",
  closed: "Staff closed this request.",
  expired: "This staff request expired. Contact the center office if you still need help.",
  unavailable: "The desk can’t take an in-chat request right now.",
};

function Handoff({ turn, controls }: { turn: AssistantTurn; controls?: ParentControls }) {
  const { handoff } = turn;
  if (!handoff) return null;
  if (handoff === "offered") {
    return controls && <button className="secondary" disabled={controls.disabled} onClick={() => { void controls.askStaff(turn.exchangeId); }}>{controls.availability === "away" ? "Leave a message" : "Ask the office"}</button>;
  }
  return <>
    <p className="request-status" role="status">{messages[handoff]}</p>
    {controls && (handoff === "expired" || handoff === "unavailable") && <OfficeContact />}
  </>;
}

function PendingControls({ answer, controls }: { answer: ParentAnswer; controls?: ParentControls }) {
  if (answer.outcome === "staff_review_pending") return <p className="request-status" role="status">Waiting for staff review</p>;
  if (answer.outcome !== "confirmation_required" || !controls) return null;
  return <>
    <p className="request-status" role="status">Waiting for your confirmation</p>
    <div className="times">
      <button disabled={controls.disabled} onClick={() => { void controls.decide(answer.pendingActionId, "confirm"); }}>Confirm simulated tour</button>
      <button className="secondary" disabled={controls.disabled} onClick={() => { void controls.decide(answer.pendingActionId, "cancel"); }}>Cancel tour</button>
    </div>
  </>;
}

function TurnContents({ turn, controls }: { turn: Turn; controls?: ParentControls }) {
  if (turn.role === "parent") return <><strong>{controls ? "You" : "Parent"}</strong><p>{turn.message}</p></>;
  if (turn.role === "staff") return <><strong>{turn.author}</strong><p>{turn.message}</p></>;
  const { response } = turn;
  return <>
    {!controls && <strong>AI front desk</strong>}
    <p>{response.message}</p>
    {response.outcome === "action_completed" && <TourReceipt receipt={response.receipt} />}
    {controls && ["restricted", "expired"].includes(response.outcome) && <OfficeContact />}
    <PendingControls answer={response} controls={controls} />
    <Handoff turn={turn} controls={controls} />
  </>;
}

export function ChatHistory({ turns, controls, focus, greeting }: {
  greeting?: string; turns: Turn[]; controls?: ParentControls; focus?: string;
}) {
  return <div className="chat-history" role="log" aria-label="Conversation">
    {greeting && <div className="assistant"><p>{greeting}</p></div>}
    {turns.map(turn => <div className={`${turn.role}${turn.exchangeId === focus ? " focused-exchange" : ""}`}
      key={`${turn.exchangeId}:${turn.role}`}>
      <TurnContents turn={turn} controls={controls} />
      {!controls && turn.role === "staff" && <time dateTime={turn.sentAt}>{new Date(turn.sentAt).toLocaleString()}</time>}
    </div>)}
  </div>;
}
