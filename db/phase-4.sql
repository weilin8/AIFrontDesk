CREATE TABLE IF NOT EXISTS desk_staff_handoffs (
  workspace_id uuid NOT NULL,
  center_id uuid NOT NULL,
  exchange_id uuid NOT NULL,
  requested_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > requested_at),
  replied_at timestamptz,
  reply_message text CHECK (length(reply_message) BETWEEN 1 AND 2000),
  closed_at timestamptz,
  staff_id uuid,
  CHECK ((replied_at IS NULL) = (reply_message IS NULL)),
  CHECK (replied_at IS NULL OR closed_at IS NULL),
  CHECK ((replied_at IS NULL AND closed_at IS NULL) = (staff_id IS NULL)),
  PRIMARY KEY (workspace_id, center_id, exchange_id),
  FOREIGN KEY (workspace_id, center_id, exchange_id) REFERENCES desk_exchanges (workspace_id, center_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, center_id, staff_id) REFERENCES desk_sessions (workspace_id, center_id, actor_id)
);

CREATE OR REPLACE VIEW desk_review_queue AS
SELECT e.workspace_id, e.center_id, e.id, e.sequence, coalesce(h.requested_at, e.created_at) AS created_at,
  CASE WHEN h.exchange_id IS NOT NULL AND e.trace->'response'->>'reasonCode' = 'staff_requested'
    THEN 'parent_handoff' ELSE e.trace->'response'->>'reasonCode' END AS reason,
  e.trace->'response'->'sources' AS sources,
  coalesce(d.status, CASE
    WHEN r.approval_id IS NOT NULL AND e.trace->'response'->>'reasonCode' NOT LIKE 'discounts_%' THEN 'resolved'
    WHEN h.replied_at IS NOT NULL AND e.trace->'response'->>'reasonCode' NOT LIKE 'discounts_%' THEN 'resolved'
    WHEN h.closed_at IS NOT NULL THEN 'dismissed'
    ELSE 'pending' END) AS status,
  CASE WHEN e.trace->'response'->>'reasonCode' LIKE 'discounts_%' AND h.exchange_id IS NOT NULL
    THEN NULL ELSE coalesce(h.expires_at, a.expires_at) END AS expires_at,
  h.exchange_id IS NOT NULL AS has_handoff,
  a.id AS approval_id
FROM desk_exchanges e
LEFT JOIN desk_review_dispositions d
  ON (d.workspace_id, d.center_id, d.review_id) = (e.workspace_id, e.center_id, e.id)
LEFT JOIN desk_staff_handoffs h
  ON (h.workspace_id, h.center_id, h.exchange_id) = (e.workspace_id, e.center_id, e.id)
LEFT JOIN desk_approvals a
  ON (a.workspace_id, a.center_id, a.id) = (e.workspace_id, e.center_id, (e.trace->'response'->>'pendingActionId')::uuid)
LEFT JOIN desk_action_results r
  ON (r.workspace_id, r.center_id, r.approval_id) = (a.workspace_id, a.center_id, a.id)
WHERE h.exchange_id IS NOT NULL
   OR (e.trace->'response'->>'outcome' IN ('failed', 'restricted', 'urgent', 'staff_review_pending')
     AND e.trace->'response'->>'reasonCode' <> 'staff_requested')
   OR e.trace->'response'->>'risk' = 'sensitive';
