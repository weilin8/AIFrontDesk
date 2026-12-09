ALTER TABLE desk_policy_versions ADD COLUMN IF NOT EXISTS topic text NOT NULL DEFAULT 'hours'
  CHECK (topic IN ('hours', 'closures', 'tuition', 'backup_lunch', 'illness', 'allergies', 'pickup', 'tours', 'discounts'));

CREATE INDEX IF NOT EXISTS desk_policy_topic ON desk_policy_versions (workspace_id, center_id, topic, policy_id, version DESC);

CREATE TABLE IF NOT EXISTS desk_operational_evidence (
  workspace_id uuid NOT NULL,
  center_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('calendar', 'tuition', 'menu', 'tour_slot')),
  lookup_key text NOT NULL,
  record_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
  effective_from date NOT NULL,
  effective_until date,
  fresh_until timestamptz,
  data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object'),
  CHECK (effective_until IS NULL OR effective_from < effective_until),
  PRIMARY KEY (workspace_id, center_id, kind, lookup_key, record_id, version),
  FOREIGN KEY (workspace_id, center_id) REFERENCES desk_workspaces ON DELETE CASCADE
);

CREATE OR REPLACE FUNCTION desk_seed_read_evidence(workspace uuid, center uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE
  infant_rate uuid := gen_random_uuid();
  tour_slot uuid := gen_random_uuid();
BEGIN
  PERFORM 1 FROM desk_workspaces WHERE (id, center_id) = (workspace, center) FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM desk_operational_evidence WHERE (workspace_id, center_id) = (workspace, center)) THEN
    RETURN;
  END IF;

  INSERT INTO desk_policy_versions
    (workspace_id, center_id, policy_id, version, title, body, audience, topic, effective_from)
  VALUES
    (workspace, center, gen_random_uuid(), 2, 'Backup lunch', 'Backup lunch is available on open days.', 'all', 'backup_lunch', '2027-01-01'),
    (workspace, center, gen_random_uuid(), 2, 'Fictional illness policy', 'The Little Oaks demo handbook requires a fever-free period of 24 hours.', 'all', 'illness', '2027-01-01'),
    (workspace, center, gen_random_uuid(), 1, 'Preschool tours', 'Simulated tours are offered on weekdays by appointment.', 'all', 'tours', '2027-01-01');

  INSERT INTO desk_operational_evidence
    (workspace_id, center_id, kind, lookup_key, record_id, version, title, effective_from, effective_until, data)
  SELECT workspace, center, 'tuition', program, record, version, title, starts, '2028-01-01',
    jsonb_build_object('amountInCents', cents, 'currency', 'USD', 'interval', 'month')
  FROM (VALUES
    ('infant', infant_rate, 1, 'Infant tuition', DATE '2027-01-01', 175000),
    ('infant', infant_rate, 2, 'Infant tuition', DATE '2027-07-01', 185000),
    ('toddler', gen_random_uuid(), 1, 'Toddler tuition', DATE '2027-01-01', 162500),
    ('preschool', gen_random_uuid(), 1, 'Preschool tuition', DATE '2027-01-01', 145000)
  ) rates (program, record, version, title, starts, cents);

  INSERT INTO desk_operational_evidence
    (workspace_id, center_id, kind, lookup_key, record_id, version, title, effective_from, effective_until, data)
  SELECT workspace, center, 'calendar', to_char(day, 'YYYY-MM-DD'), gen_random_uuid(), 1,
    'Little Oaks 2027 calendar', day, day + 1,
    CASE WHEN closure IS NOT NULL OR extract(isodow FROM day) > 5
      THEN jsonb_build_object('status', 'closed', 'reason', COALESCE(closure, 'Weekend'))
      ELSE jsonb_build_object('status', 'open',
        'opensAt', to_char((day + TIME '07:30') AT TIME ZONE 'America/Los_Angeles' AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'closesAt', to_char((day + TIME '17:30') AT TIME ZONE 'America/Los_Angeles' AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
    END
  FROM (SELECT DATE '2027-01-01' + offset_day AS day FROM generate_series(0, 364) days(offset_day)) days
  LEFT JOIN (VALUES
    (DATE '2027-01-01', 'New Year''s Day'), (DATE '2027-07-05', 'Independence Day observed'),
    (DATE '2027-11-11', 'Veterans Day'), (DATE '2027-11-25', 'Thanksgiving')
  ) holidays (holiday, closure) ON holiday = day;

  INSERT INTO desk_operational_evidence
    (workspace_id, center_id, kind, lookup_key, record_id, version, title, effective_from, effective_until, fresh_until, data)
  SELECT workspace, center, 'menu', to_char(day, 'YYYY-MM-DD'), gen_random_uuid(), 1,
    'Little Oaks daily menu', day, day + 1, (day + 1)::timestamp AT TIME ZONE 'America/Los_Angeles', jsonb_build_object('items', items)
  FROM (VALUES
    (DATE '2027-11-09', ARRAY['Soup']),
    (DATE '2027-11-10', ARRAY['Rice', 'Beans']),
    (DATE '2027-11-12', ARRAY['Pasta', 'Peas'])
  ) menus (day, items);

  INSERT INTO desk_operational_evidence
    (workspace_id, center_id, kind, lookup_key, record_id, version, title, effective_from, effective_until, fresh_until, data)
  VALUES (workspace, center, 'tour_slot', '2027-11-15', tour_slot, 1, 'Simulated 10 a.m. tour',
    '2027-11-15', '2027-11-16', '2027-11-15T18:00:00Z',
    jsonb_build_object('slotId', tour_slot, 'startsAt', '2027-11-15T18:00:00Z', 'timeZone', 'America/Los_Angeles'));
END;
$$;

CREATE OR REPLACE FUNCTION desk_seed_reads_on_workspace_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
  PERFORM desk_seed_read_evidence(NEW.id, NEW.center_id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER desk_seed_read_evidence_on_insert
AFTER INSERT ON desk_workspaces FOR EACH ROW EXECUTE FUNCTION desk_seed_reads_on_workspace_insert();

SELECT desk_seed_read_evidence(id, center_id) FROM desk_workspaces;
