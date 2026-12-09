CREATE TABLE IF NOT EXISTS desk_workspaces (
  id uuid NOT NULL,
  center_id uuid NOT NULL,
  hours_policy_id uuid NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  PRIMARY KEY (id, center_id)
);
CREATE TABLE IF NOT EXISTS desk_sessions (
  workspace_id uuid NOT NULL,
  center_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  credential_hash text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('parent', 'staff')),
  PRIMARY KEY (workspace_id, center_id, actor_id),
  FOREIGN KEY (workspace_id, center_id) REFERENCES desk_workspaces ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS desk_policy_versions (
  workspace_id uuid NOT NULL,
  center_id uuid NOT NULL,
  policy_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  title text NOT NULL,
  body text NOT NULL,
  audience text NOT NULL CHECK (audience IN ('parent', 'staff', 'all')),
  effective_from date NOT NULL,
  effective_until date,
  published_by uuid,
  published_at timestamptz NOT NULL DEFAULT now(),
  CHECK (effective_until IS NULL OR effective_from < effective_until),
  PRIMARY KEY (workspace_id, center_id, policy_id, version),
  FOREIGN KEY (workspace_id, center_id) REFERENCES desk_workspaces ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS desk_conversations (
  workspace_id uuid NOT NULL,
  center_id uuid NOT NULL,
  id uuid NOT NULL,
  actor_id uuid NOT NULL,
  PRIMARY KEY (workspace_id, center_id, id),
  UNIQUE (workspace_id, center_id, id, actor_id),
  FOREIGN KEY (workspace_id, center_id, actor_id) REFERENCES desk_sessions (workspace_id, center_id, actor_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS desk_exchanges (
  workspace_id uuid NOT NULL,
  center_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  id uuid NOT NULL,
  sequence bigint GENERATED ALWAYS AS IDENTITY,
  question text NOT NULL,
  trace jsonb NOT NULL,
  PRIMARY KEY (workspace_id, center_id, id),
  FOREIGN KEY (workspace_id, center_id, conversation_id, actor_id) REFERENCES desk_conversations (workspace_id, center_id, id, actor_id) ON DELETE CASCADE
);
ALTER TABLE desk_exchanges ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS desk_exchange_rate ON desk_exchanges (workspace_id, center_id, created_at);
CREATE INDEX IF NOT EXISTS desk_exchange_history ON desk_exchanges (workspace_id, center_id, conversation_id, sequence);

CREATE OR REPLACE FUNCTION desk_reset_workspace(old_workspace uuid, center uuid, actor uuid, new_workspace uuid, new_policy uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
  PERFORM 1 FROM desk_workspaces w JOIN desk_sessions s
    ON (s.workspace_id, s.center_id) = (w.id, w.center_id)
    WHERE (w.id, w.center_id, s.actor_id) = (old_workspace, center, actor)
      AND w.expires_at > now() AND s.role = 'staff'
    FOR UPDATE OF w;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  INSERT INTO desk_workspaces (id, center_id, hours_policy_id) VALUES (new_workspace, center, new_policy);
  DELETE FROM desk_conversations WHERE (workspace_id, center_id) = (old_workspace, center);
  UPDATE desk_sessions SET workspace_id = new_workspace WHERE (workspace_id, center_id) = (old_workspace, center);
  DELETE FROM desk_workspaces WHERE (id, center_id) = (old_workspace, center);
  IF to_regclass('desk_checkpoints.checkpoints') IS NOT NULL THEN
    DELETE FROM desk_checkpoints.checkpoint_writes WHERE split_part(thread_id, ':', 1) = old_workspace::text AND split_part(thread_id, ':', 2) = center::text;
    DELETE FROM desk_checkpoints.checkpoint_blobs WHERE split_part(thread_id, ':', 1) = old_workspace::text AND split_part(thread_id, ':', 2) = center::text;
    DELETE FROM desk_checkpoints.checkpoints WHERE split_part(thread_id, ':', 1) = old_workspace::text AND split_part(thread_id, ':', 2) = center::text;
  END IF;
  INSERT INTO desk_policy_versions
    (workspace_id, center_id, policy_id, version, title, body, audience, effective_from)
    VALUES (new_workspace, center, new_policy, 1, 'Regular weekday hours', '07:30–17:30', 'all', '2000-01-01');
  RETURN true;
END;
$$;
