CREATE TABLE IF NOT EXISTS desk_review_dispositions (
  workspace_id uuid NOT NULL,
  center_id uuid NOT NULL,
  review_id uuid NOT NULL,
  staff_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('resolved', 'dismissed')),
  decided_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, center_id, review_id),
  FOREIGN KEY (workspace_id, center_id, review_id) REFERENCES desk_exchanges (workspace_id, center_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, center_id, staff_id) REFERENCES desk_sessions (workspace_id, center_id, actor_id)
);

DO $$
BEGIN
IF to_regclass('desk_review_queue') IS NULL THEN
CREATE VIEW desk_review_queue AS
SELECT e.workspace_id, e.center_id, e.id, e.sequence, e.created_at,
  e.trace->'response'->>'reasonCode' AS reason,
  e.trace->'response'->'sources' AS sources,
  coalesce(d.status, 'pending') AS status
FROM desk_exchanges e
LEFT JOIN desk_review_dispositions d
  ON (d.workspace_id, d.center_id, d.review_id) = (e.workspace_id, e.center_id, e.id)
WHERE e.trace->'response'->>'outcome' IN ('failed', 'restricted', 'urgent', 'staff_review_pending')
   OR e.trace->'response'->>'risk' = 'sensitive';
END IF;
END;
$$;
