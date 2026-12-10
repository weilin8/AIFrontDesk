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
  PERFORM 1 FROM desk_workspaces WHERE (id, center_id) = (workspace, center) FOR UPDATE;

  INSERT INTO desk_policy_versions
    (workspace_id, center_id, policy_id, version, title, body, audience, topic, effective_from)
  SELECT workspace, center, policy_id, 3, 'Little Oaks backup lunch plan',
    'Backup lunch is available on open days for $6.50 per meal.', 'all', 'backup_lunch', '2026-12-01'
  FROM desk_policy_versions AS policy
  WHERE (workspace_id, center_id, topic, version, title, body) =
    (workspace, center, 'backup_lunch', 2, 'Backup lunch', 'Backup lunch is available on open days.')
  AND NOT EXISTS (
    SELECT 1 FROM desk_policy_versions AS newer
    WHERE (newer.workspace_id, newer.center_id, newer.policy_id) = (workspace, center, policy.policy_id) AND newer.version > 2
  )
  ON CONFLICT DO NOTHING;

  INSERT INTO desk_operational_evidence
    (workspace_id, center_id, kind, lookup_key, record_id, version, title, effective_from, effective_until, data)
  SELECT workspace, center, 'calendar', to_char(day, 'YYYY-MM-DD'), gen_random_uuid(), 1,
    'Little Oaks December 2026 calendar', day, day + 1,
    CASE WHEN holiday IS NOT NULL OR extract(isodow FROM day) > 5
      THEN jsonb_build_object('status', 'closed', 'reason', COALESCE(holiday, 'Weekend'))
      ELSE jsonb_build_object('status', 'open',
        'opensAt', to_char((day + TIME '07:30') AT TIME ZONE 'America/Los_Angeles' AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'closesAt', to_char((day + TIME '17:30') AT TIME ZONE 'America/Los_Angeles' AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
    END
  FROM (SELECT DATE '2026-12-01' + offset_day AS day FROM generate_series(0, 30) AS days(offset_day)) AS dates
  LEFT JOIN (VALUES
    (DATE '2026-12-24', 'Winter break'), (DATE '2026-12-25', 'Winter break'), (DATE '2026-12-31', 'Winter break')
  ) AS holidays(holiday_date, holiday) ON holiday_date = day
  WHERE NOT EXISTS (
    SELECT 1 FROM desk_operational_evidence
    WHERE (workspace_id, center_id, kind, lookup_key) = (workspace, center, 'calendar', to_char(day, 'YYYY-MM-DD'))
  );

  INSERT INTO desk_operational_evidence
    (workspace_id, center_id, kind, lookup_key, record_id, version, title, effective_from, effective_until, fresh_until, data)
  SELECT workspace, center, 'menu', to_char(day, 'YYYY-MM-DD'), gen_random_uuid(), 1,
    'Little Oaks daily menu', day, day + 1, (day + 1)::timestamp AT TIME ZONE 'America/Los_Angeles',
    jsonb_build_object('items', items)
  FROM (SELECT DATE '2026-12-01' + offset_day AS day FROM generate_series(0, 61) AS days(offset_day)) AS dates
  JOIN (VALUES
    (1, ARRAY['Tomato pasta', 'Green peas', 'Apple slices']),
    (2, ARRAY['Baked chicken', 'Brown rice', 'Roasted carrots']),
    (3, ARRAY['Bean and cheese quesadilla', 'Cucumber slices', 'Orange wedges']),
    (4, ARRAY['Lentil soup', 'Whole-grain roll', 'Pear slices']),
    (5, ARRAY['Turkey sandwich', 'Baby carrots', 'Banana'])
  ) AS rotation(weekday, items) ON weekday = extract(isodow FROM day)
  WHERE EXISTS (
    SELECT 1 FROM desk_operational_evidence
    WHERE (workspace_id, center_id, kind, lookup_key) = (workspace, center, 'calendar', to_char(day, 'YYYY-MM-DD'))
      AND data->>'status' = 'open'
  ) AND NOT EXISTS (
    SELECT 1 FROM desk_operational_evidence
    WHERE (workspace_id, center_id, kind, lookup_key) = (workspace, center, 'menu', to_char(day, 'YYYY-MM-DD'))
  );

  WITH appointments AS (
    SELECT day, slot_time, (day + slot_time) AT TIME ZONE 'America/Los_Angeles' AS starts_at, gen_random_uuid() AS slot_id
    FROM (SELECT DATE '2026-12-01' + offset_day AS day FROM generate_series(0, 61) AS days(offset_day)) AS dates
    JOIN (VALUES (2, TIME '10:00'), (4, TIME '10:30'), (4, TIME '15:30')) AS slots(weekday, slot_time)
      ON weekday = extract(isodow FROM day)
  )
  INSERT INTO desk_operational_evidence
    (workspace_id, center_id, kind, lookup_key, record_id, version, title, effective_from, effective_until, fresh_until, data)
  SELECT workspace, center, 'tour_slot', to_char(day, 'YYYY-MM-DD'), slot_id, 1,
    'Little Oaks simulated ' || to_char(day + slot_time, 'HH12:MI AM') || ' tour', day, day + 1, starts_at,
    jsonb_build_object('slotId', slot_id,
      'startsAt', to_char(starts_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'timeZone', 'America/Los_Angeles')
  FROM appointments
  WHERE EXISTS (
    SELECT 1 FROM desk_operational_evidence
    WHERE (workspace_id, center_id, kind, lookup_key) = (workspace, center, 'calendar', to_char(day, 'YYYY-MM-DD'))
      AND data->>'status' = 'open'
  ) AND NOT EXISTS (
    SELECT 1 FROM desk_operational_evidence
    WHERE (workspace_id, center_id, kind, lookup_key) = (workspace, center, 'tour_slot', to_char(day, 'YYYY-MM-DD'))
      AND data->>'startsAt' = to_char(starts_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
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
