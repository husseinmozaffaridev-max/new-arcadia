ALTER TABLE scenario_messages
  ADD COLUMN IF NOT EXISTS exchange_relationship_id uuid
  REFERENCES relationships(id) ON DELETE SET NULL;
