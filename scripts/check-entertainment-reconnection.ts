import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { db } from "../src/modules/model/infrastructure/persistence/drizzle/client";
import { reconnectPort } from "../src/modules/model/infrastructure/persistence/drizzle/repositories/reconnect-port";
async function main() {
  const project = process.argv[2];
  assert(project);
  const rollback = new Error("rollback test");
  for (const type of [
    "FunctionalExchange",
    "ComponentExchange",
    "PhysicalLink",
  ]) {
    try {
      await db.transaction(async (tx) => {
        const choices =
          await tx.execute(sql`select r.id,r.model_id,r.target_element_id old,p.id port,p.properties->>'capellaSemanticId' sem,
       r.properties->>'capellaSemanticId' edge_sem from relationships r
       join models m on m.id=r.model_id join elements t on r.target_element_id=t.id join elements s on r.source_element_id=s.id
       join elements p on p.model_id=r.model_id and p.type=t.type and p.parent_id is not null
       where m.project_id=${project} and r.type=${type} and t.type like '%Port'
       and p.properties->>'capellaRepresentationId'=t.properties->>'capellaRepresentationId'
       and p.properties->>'capellaSemanticId' not in(s.properties->>'capellaSemanticId',t.properties->>'capellaSemanticId')
       order by r.id,p.id limit 1`);
        const c = choices.rows[0];
        assert(c);
        const input = {
          modelId: String(c.model_id),
          edgeId: String(c.id),
          previousPortId: String(c.old),
          portId: String(c.port),
          end: "target" as const,
        };
        await reconnectPort(input, tx);
        const peers =
          await tx.execute(sql`select t.properties->>'capellaSemanticId' sem from relationships r join elements t on t.id=r.target_element_id
      where r.model_id=${c.model_id} and r.properties->>'capellaSemanticId'=${c.edge_sem} and r.type=${type}`);
        assert(
          peers.rows.length && peers.rows.every((row) => row.sem === c.sem),
        );
        await assert.rejects(reconnectPort(input, tx), /changed/);
        throw rollback;
      });
    } catch (e) {
      if (e !== rollback) throw e;
      console.log(type, "reconnection and stale edit checks passed");
    }
  }
}
main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
