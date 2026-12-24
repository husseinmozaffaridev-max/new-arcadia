import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { db } from "../src/modules/model/infrastructure/persistence/drizzle/client";
import { DrizzleElementRepository } from "../src/modules/model/infrastructure/persistence/drizzle/repositories/element";

import { DrizzleRelationshipRepository } from "../src/modules/model/infrastructure/persistence/drizzle/repositories/relationship";

async function verify() {
  const project = process.argv[2];
  assert(project, "Pass an Entertainment project ID");
  const views =
    await db.execute(sql`SELECT d.name, d.model_id, d.viewport->>'capellaRepresentationId' rep
    FROM diagrams d JOIN models m ON d.model_id=m.id WHERE m.project_id=${project}
    AND d.viewport ? 'capellaRepresentationId' ORDER BY d.name`);
  assert.equal(views.rows.length, 20);
  const rollback = new Error("rollback verification");
  for (const view of views.rows) {
    try {
      await db.transaction(async (tx) => {
        const edge = await tx.execute(sql`SELECT a.id, array(
          SELECT b.id FROM relationships b WHERE b.model_id=a.model_id AND
            b.properties->>'capellaSemanticId'=a.properties->>'capellaSemanticId'
            AND b.properties->>'capellaType'=a.properties->>'capellaType'
          ) peers FROM relationships a WHERE a.model_id=${view.model_id}
          AND a.properties->>'capellaRepresentationId'=${view.rep}
          AND length(a.properties->>'capellaSemanticId')>0 ORDER BY a.id LIMIT 1`);
        if (edge.rows.length) {
          const { id, peers } = edge.rows[0];
          assert(
            await new DrizzleRelationshipRepository(tx).removeRelationship({
              id: String(id),
            }),
          );
          const remaining =
            await tx.execute(sql`SELECT id FROM relationships WHERE id=ANY(${sql.param(peers)}::uuid[])
            UNION ALL SELECT id FROM diagrams WHERE model_id=${view.model_id} AND
            (viewport->'visibleRelationshipIds') ?| ${sql.param(peers)}::text[]`);
          assert.equal(remaining.rows.length, 0);
        }
        const pick = await tx.execute(sql`SELECT a.id, array(
            SELECT b.id FROM elements b WHERE b.model_id=a.model_id
              AND b.properties->>'capellaSemanticId'=a.properties->>'capellaSemanticId'
              AND b.properties->>'capellaType'=a.properties->>'capellaType'
          ) peers FROM elements a WHERE a.model_id=${view.model_id}
          AND a.properties->>'capellaRepresentationId'=${view.rep}
          AND length(a.properties->>'capellaSemanticId')>0 ORDER BY cardinality(array(
            SELECT b.id FROM elements b WHERE b.model_id=a.model_id
            AND b.properties->>'capellaSemanticId'=a.properties->>'capellaSemanticId'
          )) DESC, a.id LIMIT 1`);
        const { id, peers } = pick.rows[0];
        const repo = new DrizzleElementRepository(tx);
        assert(await repo.removeElement({ id: String(id) }));
        const remnants =
          await tx.execute(sql`SELECT id FROM elements WHERE id=ANY(${sql.param(peers)}::uuid[])
          UNION ALL SELECT id FROM diagrams WHERE model_id=${view.model_id} AND EXISTS(
            SELECT 1 FROM unnest(element_layouts) AS layout WHERE layout->>'elementId'=ANY(${sql.param(peers)}::text[]))`);
        assert.equal(remnants.rows.length, 0);
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
      console.log(view.name, "passed");
    }
  }
}
verify()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
