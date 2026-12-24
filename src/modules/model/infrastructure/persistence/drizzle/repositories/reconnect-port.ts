import { and, eq, sql } from "drizzle-orm";
import { ConnectionPolicy } from "../../../../domain/policies/connection";
import { canOwnArchitecturePort } from "../../../../domain/relationships/rules";
import { ElementType } from "../../../../domain/value-objects/element-type";
import { RelationshipType } from "../../../../domain/value-objects/relationship-type";
import { db } from "../client";
import { elements, relationships } from "../schemas";
export type ReconnectPortInput = {
  modelId: string;
  edgeId: string;
  end: "source" | "target";
  portId: string;
  previousPortId: string;
};
export async function reconnectPort(
  input: ReconnectPortInput,
  client: Pick<typeof db, "transaction"> = db,
) {
  if (input.end !== "source" && input.end !== "target")
    throw new Error("Choose a connection endpoint");
  await client.transaction(async (tx) => {
    const [edge] = await tx
      .select()
      .from(relationships)
      .where(
        and(
          eq(relationships.modelId, input.modelId),
          eq(relationships.id, input.edgeId),
        ),
      )
      .for("update");
    if (
      !edge ||
      !["ComponentExchange", "FunctionalExchange", "PhysicalLink"].includes(
        edge.type,
      )
    )
      throw new Error("Select a port-based exchange or physical link");
    const field =
      input.end === "source" ? "sourceElementId" : "targetElementId";
    const opposite =
      input.end === "source" ? "targetElementId" : "sourceElementId";
    if (edge[field] !== input.previousPortId)
      throw new Error("This connection changed. Refresh the diagram.");
    const rows = await tx
      .select({
        id: elements.id,
        type: elements.type,
        parentId: elements.parentId,
        properties: sql<
          Record<string, string>
        >`jsonb_build_object('semantic',${elements.properties}->'capellaSemanticId','kind',${elements.properties}->'capellaType','view',${elements.properties}->'capellaRepresentationId')`,
      })
      .from(elements)
      .where(eq(elements.modelId, input.modelId));
    const byId = new Map(rows.map((row) => [row.id, row]));
    const port = byId.get(input.portId);
    if (!port) throw new Error("Choose a port from this model");
    const props = edge.properties as Record<string, string>;
    const peers =
      props.capellaSemanticId && props.capellaType
        ? await tx
            .select()
            .from(relationships)
            .where(
              and(
                eq(relationships.modelId, input.modelId),
                eq(relationships.type, edge.type),
                sql`${relationships.properties}->>'capellaSemanticId'=${props.capellaSemanticId} AND ${relationships.properties}->>'capellaType'=${props.capellaType}`,
              ),
            )
            .for("update")
        : [edge];
    for (const peer of peers) {
      const view = (peer.properties as Record<string, string>)
        .capellaRepresentationId;
      const candidates = rows.filter(
        (row) =>
          port.properties.semantic &&
          row.properties.semantic === port.properties.semantic &&
          row.properties.kind === port.properties.kind &&
          row.properties.view === view,
      );
      const replacement =
        peer.id !== edge.id && candidates.length === 1 ? candidates[0] : port;
      const other = byId.get(peer[opposite]);
      if (
        !other ||
        other.id === replacement.id ||
        (replacement.properties.semantic &&
          replacement.properties.semantic === other.properties.semantic)
      )
        throw new Error("Choose distinct endpoints");
      for (const endpoint of [replacement, other]) {
        const owner = endpoint.parentId && byId.get(endpoint.parentId);
        if (
          !owner ||
          !canOwnArchitecturePort(
            ElementType.from(endpoint.type).value,
            ElementType.from(owner.type).value,
          )
        )
          throw new Error("Choose a port with a compatible owner");
      }
      const a = ElementType.from(replacement.type),
        b = ElementType.from(other.type);
      ConnectionPolicy.assertAllowed(
        input.end === "source" ? a : b,
        input.end === "source" ? b : a,
        RelationshipType.from(edge.type),
      );
      await tx
        .update(relationships)
        .set({
          [field]: replacement.id,
          properties: sql`${relationships.properties} - ${input.end + "DeploymentId"}::text`,
          updatedAt: new Date(),
        })
        .where(eq(relationships.id, peer.id));
    }
  });
}
