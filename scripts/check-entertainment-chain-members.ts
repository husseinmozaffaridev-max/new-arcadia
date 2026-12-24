import assert from "node:assert/strict";
import { db as modelDatabase } from "../src/modules/model/infrastructure/persistence/drizzle/client";
import { DrizzleElementRepository } from "../src/modules/model/infrastructure/persistence/drizzle/repositories/element";
import { DrizzleRelationshipRepository } from "../src/modules/model/infrastructure/persistence/drizzle/repositories/relationship";
import { UpdateElementUseCase } from "../src/modules/model/application/use-cases/update-element";
import { Client } from "pg";
import { importedChainGraph } from "../src/modules/model/ui/helpers/imported-chain-graph";
import { resolveChainGraph } from "../src/modules/model/domain/policies/chain-graph";
async function main() {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    const { rows: models } = await db.query(
      "SELECT id FROM models WHERE project_id=$1",
      [process.argv[2]],
    );
    let chains = 0;
    let failed = 0;
    for (const model of models) {
      const { rows: nodes } = await db.query(
        'SELECT id,name,type,parent_id AS "parentId",properties FROM elements WHERE model_id=$1',
        [model.id],
      );
      const { rows: edges } = await db.query(
        'SELECT id,name,type,source_element_id AS "sourceElementId",target_element_id AS "targetElementId",properties FROM relationships WHERE model_id=$1',
        [model.id],
      );
      for (const chain of nodes.filter(
        (row) => row.properties.capellaType === "FunctionalChain",
      )) {
        chains++;
        const graph = importedChainGraph(chain, nodes, edges);
        if (!graph) throw Error("Missing native chain");
        const refs = new Set([...nodes, ...edges].map((row) => row.id));
        const missing = graph.nodes.filter(
          (n) => n.kind !== "control" && !refs.has(n.referenceId),
        ).length;
        const valid = resolveChainGraph(
          chain.id,
          nodes.map((row) =>
            row.id === chain.id
              ? { ...row, properties: { ...row.properties, chainGraph: graph } }
              : row,
          ),
          edges,
        );
        if (!valid || missing) failed++;
        if (valid && !missing) {
          const rollback = new Error("Roll back chain member edit");
          try {
            await modelDatabase.transaction(async (tx) => {
              const repo = new DrizzleElementRepository(tx);
              const updater = new UpdateElementUseCase(
                repo,
                new DrizzleRelationshipRepository(tx),
              );
              const reordered = { ...graph, nodes: [...graph.nodes].reverse() };
              await updater.execute({
                payload: {
                  id: chain.id,
                  name: chain.name,
                  properties: {
                    status: chain.properties.status,
                    chainGraph: reordered,
                  },
                },
                context: { token: "fixture" },
              });
              const saved = await repo.findElementById({ id: chain.id });
              assert.deepEqual(
                saved?.properties.chainGraph,
                JSON.parse(JSON.stringify(reordered)),
              );
              throw rollback;
            });
          } catch (error) {
            if (error !== rollback) throw error;
          }
        }
        console.log(
          chain.name,
          graph.nodes.length,
          "involvements,",
          missing,
          "unresolved,",
          valid ? "passed" : "failed",
        );
      }
    }
    if (chains === 0 || failed)
      throw Error(`${failed} failed out of ${chains} chains`);
  } finally {
    await db.end();
  }
}
main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
