import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Client } from "pg";

async function main() {
  const projectId = process.argv[2];
  assert(projectId, "Pass the Entertainment project ID");
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query("BEGIN");
    const views = await client.query<{
      id: string;
      name: string;
      model_id: string;
    }>(
      `SELECT d.viewport->>'capellaRepresentationId' id, d.name, d.model_id
       FROM diagrams d JOIN models m ON m.id = d.model_id
       WHERE m.project_id = $1 AND d.viewport ? 'capellaRepresentationId' ORDER BY d.name`,
      [projectId],
    );
    assert.equal(views.rowCount, 20);
    for (const view of views.rows) {
      let checked = 0;
      for (const table of ["elements", "relationships"]) {
        await client.query("SAVEPOINT occurrence_edit");
        const { rows } = await client.query(
          `SELECT a.id, a.name, a.properties->>'capellaSemanticId' semantic_id
           FROM ${table} a WHERE a.model_id = $1 AND a.properties->>'capellaRepresentationId' = $2
           AND EXISTS (SELECT 1 FROM ${table} b WHERE b.model_id = a.model_id
             AND b.properties->>'capellaSemanticId' = a.properties->>'capellaSemanticId'
             AND b.properties->>'capellaRepresentationId' <> $2 AND b.name = a.name)
           ORDER BY a.id LIMIT 1`,
          [view.model_id, view.id],
        );
        if (rows.length) {
          const sample = rows[0];
          const peers = `SELECT id, name, properties FROM elements WHERE model_id=$1
            AND properties->>'capellaSemanticId'=$2 UNION ALL
            SELECT id, name, properties FROM relationships WHERE model_id=$1
            AND properties->>'capellaSemanticId'=$2 ORDER BY id`;
          const args = [view.model_id, sample.semantic_id];
          const before = (await client.query(peers, args)).rows;
          const name = `Verification ${randomUUID()}`;
          await client.query(`UPDATE ${table} SET name=$1 WHERE id=$2`, [
            name,
            sample.id,
          ]);
          const after = (await client.query(peers, args)).rows;
          assert.deepEqual(
            after,
            before.map((row) => ({
              ...row,
              name: row.name === sample.name ? name : row.name,
            })),
          );
          checked++;
        }
        await client.query("ROLLBACK TO SAVEPOINT occurrence_edit");
        await client.query("RELEASE SAVEPOINT occurrence_edit");
      }
      if (checked) {
        console.log(`${view.name}: verified shared edit`);
      } else {
        const { rows } = await client.query(
          `SELECT id FROM elements WHERE model_id=$1 AND properties->>'capellaRepresentationId'=$2
           ORDER BY id LIMIT 1`,
          [view.model_id, view.id],
        );
        assert(rows.length, `Empty view: ${view.name}`);
        const name = `Isolation ${randomUUID()}`;
        await client.query("SAVEPOINT isolated_edit");
        await client.query("UPDATE elements SET name=$1 WHERE id=$2", [
          name,
          rows[0].id,
        ]);
        const otherViews = await client.query(
          `SELECT id FROM elements WHERE name=$1 AND properties->>'capellaRepresentationId' <> $2
           UNION ALL SELECT id FROM relationships WHERE name=$1 AND properties->>'capellaRepresentationId' <> $2`,
          [name, view.id],
        );
        assert.equal(otherViews.rowCount, 0);
        await client.query("ROLLBACK TO SAVEPOINT isolated_edit");
        await client.query("RELEASE SAVEPOINT isolated_edit");
        console.log(
          `${view.name}: verified isolated edit (no matching peer caption)`,
        );
      }
    }
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
