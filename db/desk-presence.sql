ALTER TABLE desk_workspaces ADD COLUMN IF NOT EXISTS presence_mode text NOT NULL DEFAULT 'automatic'
  CHECK (presence_mode IN ('automatic', 'online', 'away'));

CREATE TABLE IF NOT EXISTS desk_staff_presence (
  workspace_id uuid NOT NULL,
  center_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  tab_id uuid NOT NULL,
  refreshed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id, center_id, actor_id, tab_id),
  FOREIGN KEY (workspace_id, center_id) REFERENCES desk_workspaces (id, center_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS desk_staff_presence_fresh
  ON desk_staff_presence (workspace_id, center_id, refreshed_at);
