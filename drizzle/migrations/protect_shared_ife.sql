CREATE TABLE IF NOT EXISTS installed_ife_examples (
  project_id text PRIMARY KEY,
  kind text NOT NULL,
  installed_at timestamp NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION protect_shared_ife_example() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  row_data jsonb;
  project text;
BEGIN
  FOREACH row_data IN ARRAY ARRAY[to_jsonb(OLD), to_jsonb(NEW)] LOOP
    IF row_data IS NULL THEN CONTINUE; END IF;
    project := row_data->>'project_id';
    IF project IS NULL AND row_data ? 'model_id' THEN
      SELECT project_id INTO project FROM models WHERE id = (row_data->>'model_id')::uuid;
    END IF;
    IF EXISTS (SELECT 1 FROM installed_ife_examples WHERE project_id = project AND kind = 'shared') THEN
      RAISE EXCEPTION 'The bundled IFE example is read-only. Create an editable copy using the IFE checkbox.'
        USING ERRCODE = '42501';
    END IF;
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE target text;
BEGIN
  FOREACH target IN ARRAY ARRAY[
    'models', 'elements', 'relationships', 'diagrams', 'trace_links', 'scenarios',
    'class_elements', 'class_diagrams', 'class_enumeration_literals', 'class_properties',
    'class_operations', 'class_operation_parameters', 'class_relationships',
    'modes', 'states', 'state_transitions', 'exchange_items', 'exchange_item_allocations',
    'model_versions', 'shared_links'
  ] LOOP
    EXECUTE format('CREATE OR REPLACE TRIGGER protect_shared_ife BEFORE INSERT OR UPDATE OR DELETE ON %I
      FOR EACH ROW EXECUTE FUNCTION protect_shared_ife_example()', target);
  END LOOP;
END $$;
