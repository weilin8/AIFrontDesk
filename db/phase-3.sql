CREATE TABLE IF NOT EXISTS desk_action_results (
  workspace_id uuid NOT NULL,
  center_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  approval_id uuid NOT NULL,
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, center_id, approval_id),
  FOREIGN KEY (workspace_id, center_id, approval_id) REFERENCES desk_approvals (workspace_id, center_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, center_id, conversation_id) REFERENCES desk_conversations (workspace_id, center_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS desk_bookings (
  workspace_id uuid NOT NULL,
  center_id uuid NOT NULL,
  approval_id uuid NOT NULL,
  slot_id uuid NOT NULL,
  booking_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  time_zone text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, center_id, booking_id),
  UNIQUE (workspace_id, center_id, approval_id),
  UNIQUE (workspace_id, center_id, slot_id),
  FOREIGN KEY (workspace_id, center_id, approval_id) REFERENCES desk_approvals (workspace_id, center_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS desk_replays (
  workspace_id uuid NOT NULL,
  center_id uuid NOT NULL,
  original_trace_id uuid NOT NULL,
  replay_trace_id uuid NOT NULL,
  trace jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, center_id, replay_trace_id),
  FOREIGN KEY (workspace_id, center_id, original_trace_id) REFERENCES desk_exchanges (workspace_id, center_id, id) ON DELETE CASCADE
);

ALTER TABLE desk_review_dispositions ADD COLUMN IF NOT EXISTS replay_trace_id uuid;

CREATE OR REPLACE FUNCTION desk_seed_phase_three(workspace uuid, center uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
  INSERT INTO desk_operational_evidence
    (workspace_id, center_id, kind, lookup_key, record_id, version, title, effective_from, effective_until, fresh_until, data)
  SELECT workspace, center, 'menu', to_char(current_date, 'YYYY-MM-DD'), gen_random_uuid(), 1,
    'Little Oaks daily menu', current_date, current_date + 1, (current_date + 1)::timestamp AT TIME ZONE 'America/Los_Angeles',
    jsonb_build_object('items', ARRAY['Rice', 'Beans'])
  WHERE NOT EXISTS (
    SELECT 1 FROM desk_operational_evidence
    WHERE (workspace_id, center_id, kind, lookup_key) = (workspace, center, 'menu', to_char(current_date, 'YYYY-MM-DD'))
  );
END;
$$;

CREATE OR REPLACE FUNCTION desk_seed_phase_three_on_workspace_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
  PERFORM desk_seed_read_evidence(NEW.id, NEW.center_id);
  PERFORM desk_seed_phase_three(NEW.id, NEW.center_id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER desk_seed_phase_three_after_insert
AFTER INSERT ON desk_workspaces FOR EACH ROW EXECUTE FUNCTION desk_seed_phase_three_on_workspace_insert();

SELECT desk_seed_phase_three(id, center_id) FROM desk_workspaces;
