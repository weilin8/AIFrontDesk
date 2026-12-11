"use client";

import type { Conversation, ParentAnswer } from "../contracts/api.ts";
import { deskPhone, type StaffFollowUp } from "../contracts/handoff.ts";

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

const followUpCopy: Record<StaffFollowUp, { offer: string; action: string }> = {
  lunch: {
    offer: "I understand you need to decide whether to come back. Would you like me to ask the office to confirm with the classroom before lunch whether a meal can be set aside?",
    action: "Ask the office to check lunch",
  },
  rest: {
    offer: "I understand you want the blanket there before rest. Would you like me to ask the office whether you can drop it off before rest?",
    action: "Ask the office about blanket drop-off",
  },
};

function HandoffOffer({ turn, controls }: { turn: AssistantTurn; controls: ParentControls }) {
  const followUp = turn.staffFollowUp && followUpCopy[turn.staffFollowUp];
  const away = controls.availability === "away";
  return <>
    {followUp && <p>{followUp.offer}</p>}
    <button className="secondary" disabled={controls.disabled} onClick={() => { void controls.askStaff(turn.exchangeId); }}>
      {away ? "Leave a message" : followUp?.action ?? "Ask the office"}
    </button>
    {away && followUp && <DirectTimeSensitiveContact />}
  </>;
}

function DirectTimeSensitiveContact() {
  return <><p>If you need an answer soon, please call the office. There’s no confirmed chat reply time.</p><OfficeContact /></>;
}

function Handoff({ turn, controls }: { turn: AssistantTurn; controls?: ParentControls }) {
  const { handoff, staffFollowUp } = turn;
  if (!handoff) return null;
  if (handoff === "offered") return controls && <HandoffOffer turn={turn} controls={controls} />;
  const timeSensitivePending = handoff === "pending" && Boolean(staffFollowUp);
  return <>
    <p className="request-status" role="status">
      {timeSensitivePending ? "The office has your time-sensitive message. You can check here for their reply." : messages[handoff]}
    </p>
    {controls && timeSensitivePending && <DirectTimeSensitiveContact />}
    {controls && ["expired", "unavailable"].includes(handoff) && <OfficeContact />}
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
