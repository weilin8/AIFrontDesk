ALTER TABLE desk_operational_evidence ADD COLUMN IF NOT EXISTS published_by uuid;
ALTER TABLE desk_operational_evidence ADD COLUMN IF NOT EXISTS published_at timestamptz;

CREATE OR REPLACE VIEW desk_knowledge_versions AS
SELECT workspace_id, center_id, policy_id AS record_id,
  CASE WHEN topic = 'discounts' THEN 'discounts' ELSE policy_id::text END AS catalog_id,
  'policy'::text AS kind, topic, version, title, effective_from, effective_until, published_by, published_at,
  jsonb_build_object('content', body, 'audience', audience) AS data
FROM desk_policy_versions
UNION ALL
SELECT workspace_id, center_id, record_id, record_id::text, kind, lookup_key,
  version, title, effective_from, effective_until, published_by, published_at, data
FROM desk_operational_evidence;
