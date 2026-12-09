CREATE TABLE IF NOT EXISTS desk_approvals (
  workspace_id uuid NOT NULL,
  center_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  requester_id uuid NOT NULL,
  id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  proposal jsonb NOT NULL,
  fingerprint text NOT NULL,
  resolution jsonb,
  decided_by uuid,
  CHECK ((resolution IS NULL) = (decided_by IS NULL)),
  PRIMARY KEY (workspace_id, center_id, id),
  FOREIGN KEY (workspace_id, center_id, conversation_id, requester_id)
    REFERENCES desk_conversations (workspace_id, center_id, id, actor_id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, center_id, decided_by)
    REFERENCES desk_sessions (workspace_id, center_id, actor_id)
);
