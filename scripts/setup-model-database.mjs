import { readFile } from "node:fs/promises";
import { Client } from "pg";

const client = new Client({ connectionString: process.env.DATABASE_URL });
const fixture = JSON.parse(
  await readFile(
    new URL("../fixtures/entertainment.json", import.meta.url),
    "utf8",
  ),
);
const seedActivities = fixture.elements.filter(
  ({ type, properties }) =>
    type === "OperationalActivity" &&
    properties.capellaSemanticId &&
    !properties.capellaGraphicalId,
);
await client.connect();
try {
  await client.query("BEGIN");
  for (const migration of [
    "scenario_exchange_reference.sql",
    "capella_occurrences.sql",
    "protect_shared_ife.sql",
  ]) {
    await client.query(
      await readFile(
        new URL(`../drizzle/migrations/${migration}`, import.meta.url),
        "utf8",
      ),
    );
  }
  // The setup transaction holds the table lock until the protection is back.
  await client.query("ALTER TABLE elements DISABLE TRIGGER protect_shared_ife");
  await client.query(
    await readFile(
      new URL("../drizzle/migrations/link_ife_activities.sql", import.meta.url),
      "utf8",
    ),
    [JSON.stringify(seedActivities)],
  );
  await client.query("ALTER TABLE elements ENABLE TRIGGER protect_shared_ife");
  await client.query("COMMIT");
} finally {
  await client.end();
}
