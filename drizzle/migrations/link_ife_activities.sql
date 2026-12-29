-- Existing diagrams keep their row IDs. Only the identity metadata on the
-- original seed activities is filled in from the Capella-backed fixture.
WITH seed AS (
  SELECT * FROM jsonb_to_recordset($1::jsonb) AS activity(
    id uuid, name text, description text, created_at timestamp, properties jsonb
  )
)
UPDATE elements AS activity
SET properties = activity.properties || jsonb_build_object(
  'capellaType', seed.properties->'capellaType',
  'capellaSemanticId', seed.properties->'capellaSemanticId'
)
FROM models AS model
LEFT JOIN installed_ife_examples AS installed ON installed.project_id = model.project_id
CROSS JOIN seed
WHERE activity.model_id = model.id
  AND model.layer = 'OA'
  AND activity.type = 'OperationalActivity'
  AND NOT activity.properties ? 'capellaSemanticId'
  AND (
    (model.project_id = '8' AND activity.id = seed.id)
    OR (
      installed.project_id IS NOT NULL
      AND activity.created_at = seed.created_at
      AND activity.name = seed.name
      AND activity.description IS NOT DISTINCT FROM seed.description
    )
  );
