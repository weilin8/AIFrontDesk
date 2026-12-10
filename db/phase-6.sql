CREATE TABLE IF NOT EXISTS desk_response_ratings (
  workspace_id uuid NOT NULL,
  center_id uuid NOT NULL,
  exchange_id uuid NOT NULL,
  staff_id uuid NOT NULL,
  rating text NOT NULL CHECK (rating IN ('good', 'needs_improvement')),
  note text,
  rated_at timestamptz NOT NULL DEFAULT now(),
  review_status text CHECK (review_status IN ('resolved', 'dismissed')),
  CHECK (
    (rating = 'good' AND note IS NULL AND review_status IS NULL) OR
    (rating = 'needs_improvement' AND note IS NOT NULL AND length(btrim(note)) BETWEEN 1 AND 500)
  ),
  PRIMARY KEY (workspace_id, center_id, exchange_id),
  FOREIGN KEY (workspace_id, center_id, exchange_id) REFERENCES desk_exchanges (workspace_id, center_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, center_id, staff_id) REFERENCES desk_sessions (workspace_id, center_id, actor_id)
);

CREATE INDEX IF NOT EXISTS desk_replays_original ON desk_replays (workspace_id, center_id, original_trace_id, created_at);
