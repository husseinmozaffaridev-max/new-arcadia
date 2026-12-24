import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { UpdateElementUseCase } from "../src/modules/model/application/use-cases/update-element";
import { db } from "../src/modules/model/infrastructure/persistence/drizzle/client";
import { DrizzleElementRepository } from "../src/modules/model/infrastructure/persistence/drizzle/repositories/element";

async function main() {
  const project = process.argv[2];
  assert(project);
  const views =
    await db.execute(sql`select d.name,d.model_id,d.viewport->>'capellaRepresentationId' rep
    from diagrams d join models m on d.model_id=m.id where m.project_id=${project}
    and d.viewport ? 'capellaRepresentationId' order by d.name`);
  assert.equal(views.rows.length, 20);
  const rollback = new Error("Rollback ownership test");
  for (const v of views.rows) {
    try {
      await db.transaction(async (tx) => {
        const sample =
          await tx.execute(sql`select id,name,properties->>'capellaSemanticId' sem,properties->>'capellaType' kind
          from elements where model_id=${v.model_id} and properties->>'capellaRepresentationId'=${v.rep}
          and parent_id is not null and name<>'' and type not like '%Port'
          order by id limit 1`);
        assert(sample.rows.length, String(v.name));
        const e = sample.rows[0];
        const useCase = new UpdateElementUseCase(
          new DrizzleElementRepository(tx),
        );
        await useCase.execute({
          payload: { id: String(e.id), name: String(e.name), parentId: null },
          context: { token: "test" },
        });
        const peers =
          await tx.execute(sql`select parent_id from elements where model_id=${v.model_id}
          and properties->>'capellaSemanticId'=${e.sem} and properties->>'capellaType'=${e.kind}`);
        assert(
          peers.rows.length &&
            peers.rows.every((row) => row.parent_id === null),
        );
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
      console.log(v.name, "ownership passed");
    }
  }
}
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
