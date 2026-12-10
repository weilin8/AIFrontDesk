"use client";

import { useState } from "react";
import type { ConversationLogDetail as LogDetail } from "../contracts/conversation-log.ts";
import type { ResponseRating } from "../contracts/response-rating.ts";
import { ChatHistory } from "./chat-history.tsx";
import { RatingAttribution, RatingForm } from "./response-rating.tsx";
import { readableLabel } from "./staff-activity.tsx";
import { TraceDetails, TraceUsage } from "./trace-details.tsx";

function ReplyInspection({ exchange, conversationId, openReview, ratingSaved }: {
  exchange: LogDetail["exchanges"][number]; conversationId: string;
  openReview: (id: string) => void; ratingSaved: () => void;
}) {
  const { trace, review, replays, createdAt } = exchange;
  const [saved, setSaved] = useState<ResponseRating | null>(null);
  const rating = saved ?? exchange.rating;
  const reviewStatus = saved?.rating === "needs_improvement" ? "pending" : review?.status;
  return <div className="reply-inspection">
    <p><time dateTime={createdAt}>{new Date(createdAt).toLocaleString()}</time></p>
    <p>Original outcome: {readableLabel(trace.response.outcome)} · <TraceUsage trace={trace} /></p>
    <TraceDetails trace={trace} label="Original response and evidence" showUsage={false} />
    {replays.map(replay => <TraceDetails key={replay.trace.id} trace={replay.trace}
      label={`Read-only replay · ${new Date(replay.createdAt).toLocaleString()}`} />)}
    {rating ? <RatingAttribution rating={rating} /> : <RatingForm conversationId={conversationId} exchangeId={trace.id}
      saved={result => {
        setSaved(result);
        ratingSaved();
      }} />}
    {saved && <p role="status">Rating saved.</p>}
    {reviewStatus && <div className="times">
      <span>Review: {readableLabel(reviewStatus)}</span>
      <button className="secondary" onClick={() => { openReview(trace.id); }}>Open case in Needs attention</button>
    </div>}
  </div>;
}

export function LogConversation({ detail, close, refresh, openReview, ratingSaved, busy }: {
  detail: LogDetail; close: () => void; refresh: () => void; openReview: (id: string) => void;
  ratingSaved: () => void; busy: boolean;
}) {
  const { conversation, exchanges } = detail;
  const byExchange = new Map(exchanges.map(exchange => [exchange.trace.id, exchange]));
  return <section aria-label="Conversation detail">
    <div className="session-bar">
      <button className="secondary" onClick={close} disabled={busy}>Back to conversations</button>
      <button className="secondary" onClick={refresh} disabled={busy}>Refresh conversation</button>
    </div>
    <p className="muted">Conversation <code>{conversation.conversationId}</code></p>
    {conversation.turns.length === 0 && <p>This conversation has no saved turns.</p>}
    <ChatHistory turns={conversation.turns} inspectReply={id => {
      const exchange = byExchange.get(id);
      return exchange && <ReplyInspection exchange={exchange} conversationId={conversation.conversationId}
        openReview={openReview} ratingSaved={ratingSaved} />;
    }} />
  </section>;
}
