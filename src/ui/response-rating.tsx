"use client";

import { deskFetch } from "./desk-fetch.ts";
import { useState, type SubmitEvent } from "react";
import { ratingInput, responseRating, type RatingInput, type ResponseRating } from "../contracts/response-rating.ts";

export function RatingAttribution({ rating }: { rating: ResponseRating }) {
  return <div className="rating-attribution">
    <p><strong>{rating.rating === "good" ? "Good" : "Needs improvement"}</strong>
      {" · "}<time dateTime={rating.ratedAt}>{new Date(rating.ratedAt).toLocaleString()}</time></p>
    {rating.rating === "needs_improvement" && <p>{rating.note}</p>}
    <p className="muted">Staff actor <code>{rating.staffId}</code></p>
  </div>;
}

export function RatingForm({ conversationId, exchangeId, saved }: {
  conversationId: string; exchangeId: string; saved: (rating: ResponseRating) => void;
}) {
  const [showNote, setShowNote] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(input: RatingInput) {
    setBusy(true);
    setError("");
    try {
      const response = await deskFetch(`/api/staff/conversations/${conversationId}/ratings`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input),
      });
      if (response.status === 409) {
        setError("A rating already exists. Refresh the conversation to see it.");
        return;
      }
      if (!response.ok) throw new Error("Rating request failed");
      saved(responseRating.parse(await response.json()));
    } catch {
      setError("The rating could not be saved. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = ratingInput.safeParse({ exchangeId, rating: "needs_improvement", note: new FormData(event.currentTarget).get("note") });
    if (!parsed.success) {
      setError("Enter a reason between 1 and 500 characters.");
      return;
    }
    void save(parsed.data);
  }

  return <div aria-label="Rate original response" role="group">
    <div className="times">
      <button className="secondary" disabled={busy} onClick={() => { void save({ exchangeId, rating: "good" }); }}>Good</button>
      <button className="secondary" disabled={busy} aria-expanded={showNote} onClick={() => { setShowNote(!showNote); }}>Needs improvement</button>
    </div>
    {showNote && <form onSubmit={submit}>
      <label htmlFor={`note-${exchangeId}`}>What should improve?</label>
      <textarea id={`note-${exchangeId}`} rows={3} name="note" required maxLength={500} disabled={busy} />
      <button disabled={busy}>Save feedback</button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
