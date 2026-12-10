"use client";

import { useState } from "react";
import type { ConversationLogDetail as LogDetail } from "../contracts/conversation-log.ts";
import type { ResponseRating } from "../contracts/response-rating.ts";
import { RatingAttribution, RatingForm } from "./response-rating.tsx";
import { readableLabel } from "./staff-activity.tsx";
import { TraceDetails, TraceUsage } from "./trace-details.tsx";

export function ReplyInspection({ exchange, conversationId, openReview, ratingSaved }: {
  exchange: LogDetail["exchanges"][number]; conversationId: string;
  openReview: (id: string) => void; ratingSaved: (result: ResponseRating) => void;
}) {
  const { trace, review, replays } = exchange;
  const [saved, setSaved] = useState<ResponseRating | null>(null);
  const rating = saved ?? exchange.rating;
  const reviewStatus = saved?.rating === "needs_improvement" ? "pending" : review?.status;
  return <div className="reply-inspection">
    <p>Original outcome: {readableLabel(trace.response.outcome)} · <TraceUsage trace={trace} /></p>
    <TraceDetails trace={trace} label="Original response and evidence" showUsage={false} />
    {replays.map(replay => <TraceDetails key={replay.trace.id} trace={replay.trace}
      label={`Read-only replay · ${new Date(replay.createdAt).toLocaleString()}`} />)}
    {rating ? <RatingAttribution rating={rating} /> : <RatingForm conversationId={conversationId} exchangeId={trace.id}
      saved={result => {
        setSaved(result);
        ratingSaved(result);
      }} />}
    {saved && <p role="status">Rating saved.</p>}
    {reviewStatus && <div className="times">
      <span>Review: {readableLabel(reviewStatus)}</span>
      <button className="secondary" onClick={() => { openReview(trace.id); }}>Open case in Needs attention</button>
    </div>}
  </div>;
}
