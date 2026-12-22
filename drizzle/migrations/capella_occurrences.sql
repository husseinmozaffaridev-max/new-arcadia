-- Migrate historical allocations written in the opposite direction.
UPDATE relationships r SET source_element_id = t.id, target_element_id = s.id
FROM elements s, elements t
WHERE r.type = 'PortAllocation' AND s.id = r.source_element_id AND t.id = r.target_element_id
  AND ((s.type ~ 'Function(Input|Output)Port$' AND t.type LIKE '%ComponentPort')
    OR (s.type LIKE '%ComponentPort' AND t.type LIKE '%LinkPort'));

UPDATE elements SET type = CASE properties->>'capellaType'
  WHEN 'ControlNode' THEN 'PhysicalControlNode'
  WHEN 'ExchangeCategory' THEN 'SystemExchangeCategory'
  WHEN 'PhysicalPath' THEN 'PhysicalPath' END
WHERE (type, properties->>'capellaType') IN (
  ('PhysicalReferenceElement','ControlNode'), ('PhysicalReferenceElement','PhysicalPath'),
  ('SystemReferenceElement','ExchangeCategory'));

UPDATE relationships SET type = CASE properties->>'capellaType'
  WHEN 'FunctionalChain' THEN 'FunctionalChainProjection'
  WHEN 'PhysicalPath' THEN 'PhysicalPathProjection'
  WHEN 'ExchangeCategory' THEN 'ExchangeCategoryProjection'
  WHEN 'SequenceLink' THEN 'SequenceLink'
  ELSE 'PortAllocation' END
WHERE type = 'CapellaReferenceLink' AND properties->>'capellaType' IN
  ('FunctionalChain','PhysicalPath','ExchangeCategory','SequenceLink','ComponentPortAllocation','PortAllocation');

-- A Capella object can appear as both a box and a line in different diagrams.
-- Local captions, graphical identifiers, containment and geometry stay per view.
CREATE OR REPLACE FUNCTION sync_capella_occurrence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target_table text;
  property_name text;
  patch jsonb := '{}';
BEGIN
  FOREACH property_name IN ARRAY ARRAY['status','stereotype','portDirection','protocol','exchangeKind','controlKind'] LOOP
    IF NEW.properties->property_name IS DISTINCT FROM OLD.properties->property_name THEN
      patch := patch || jsonb_build_object(property_name, NEW.properties->property_name);
    END IF;
  END LOOP;
  IF NEW.name IS NOT DISTINCT FROM OLD.name AND NEW.description IS NOT DISTINCT FROM OLD.description
     AND patch = '{}'::jsonb THEN RETURN NEW; END IF;

  FOREACH target_table IN ARRAY ARRAY['elements','relationships'] LOOP
    EXECUTE format('UPDATE %I SET
      name = CASE WHEN name = $1 THEN $2 ELSE name END,
      description = CASE WHEN $3 THEN $4 ELSE description END,
      properties = properties || $5,
      updated_at = $6
      WHERE model_id = $7 AND properties->>''capellaSemanticId'' = $8
        AND properties->>''capellaType'' = $9 AND id <> $10', target_table)
      USING OLD.name, NEW.name, NEW.description IS DISTINCT FROM OLD.description, NEW.description,
        patch, NEW.updated_at, OLD.model_id, OLD.properties->>'capellaSemanticId',
        OLD.properties->>'capellaType', NEW.id;
  END LOOP;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER sync_capella_element AFTER UPDATE OF name,description,properties ON elements
FOR EACH ROW WHEN (pg_trigger_depth() = 0 AND OLD.properties ? 'capellaSemanticId')
EXECUTE FUNCTION sync_capella_occurrence();
CREATE OR REPLACE TRIGGER sync_capella_relationship AFTER UPDATE OF name,description,properties ON relationships
FOR EACH ROW WHEN (pg_trigger_depth() = 0 AND OLD.properties ? 'capellaSemanticId')
EXECUTE FUNCTION sync_capella_occurrence();
