import { readFile } from "node:fs/promises";
import { Client } from "pg";

const client = new Client({ connectionString: process.env.DATABASE_URL });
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
  await client.query("COMMIT");
} finally {
  await client.end();
}
