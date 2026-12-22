import { and, eq, sql } from "drizzle-orm";
import type {
  CreateRelationshipPayload,
  FindRelationshipsByModelIdQuery,
  IRelationshipRepository,
  RemoveRelationshipPayload,
  UpdateRelationshipPayload,
} from "@/modules/model/application/ports/relationship";
import {
  Relationship,
  type RelationshipProperties,
} from "../../../../domain/entities/relationship";
import { db } from "../client";
import { relationships } from "../schemas/relationship";

type RelRow = typeof relationships.$inferSelect;

function toRelationship(row: RelRow): Relationship {
  return Relationship.reconstitute({
    id: row.id,
    modelId: row.modelId,
    type: row.type,
    sourceElementId: row.sourceElementId,
    targetElementId: row.targetElementId,
    name: row.name,
    description: row.description,
    properties: row.properties as RelationshipProperties,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}

export class DrizzleRelationshipRepository implements IRelationshipRepository {
  async findRelationshipsByModelId(
    query: FindRelationshipsByModelIdQuery,
  ): Promise<Relationship[]> {
    const rows = await db
      .select()
      .from(relationships)
      .where(eq(relationships.modelId, query.modelId))
      .orderBy(relationships.createdAt, relationships.id);
    return rows.map(toRelationship);
  }

  async createRelationship(
    payload: CreateRelationshipPayload,
  ): Promise<Relationship> {
    const response = await db
      .insert(relationships)
      .values({
        modelId: payload.modelId,
        type: payload.type.value, // assuming RelationshipType has .value
        sourceElementId: payload.sourceElementId,
        targetElementId: payload.targetElementId,
        name: payload.name ?? "",
        description: payload.description ?? "",
        properties: payload.properties ?? {},
      })
      .returning();
    const [row] = response;
    if (!row) throw new Error("Failed to create relationship");
    return toRelationship(row);
  }

  async updateRelationship(
    payload: UpdateRelationshipPayload,
  ): Promise<Relationship> {
    const response = await db
      .update(relationships)
      .set({
        name: payload.name,
        description: payload.description,
        properties:
          payload.properties === undefined
            ? undefined
            : sql`${relationships.properties} || ${JSON.stringify(payload.properties)}::jsonb`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(relationships.id, payload.id),
          eq(relationships.modelId, payload.modelId),
        ),
      )
      .returning();

    const [updated] = response;

    if (!updated)
      throw new Error(`Relationship not found with id : ${payload.id}`);

    return toRelationship(updated);
  }

  async removeRelationship(
    payload: RemoveRelationshipPayload,
  ): Promise<boolean> {
    return db.transaction(async (tx) => {
      const [removed] = await tx
        .delete(relationships)
        .where(eq(relationships.id, payload.id))
        .returning();
      if (!removed) return false;
      if (removed.type === "FunctionalExchange") {
        await tx
          .update(relationships)
          .set({
            properties: sql`jsonb_set(${relationships.properties}, '{allocatedFunctionalExchangeIds}',
            (${relationships.properties}->'allocatedFunctionalExchangeIds') - ${removed.id}::text)`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(relationships.modelId, removed.modelId),
              eq(relationships.type, "ComponentExchange"),
              sql`${relationships.properties}->'allocatedFunctionalExchangeIds' ? ${removed.id}`,
            ),
          );
      }
      if (removed.type === "DeploymentLink") {
        for (const key of ["sourceDeploymentId", "targetDeploymentId"]) {
          await tx
            .update(relationships)
            .set({
              properties: sql`${relationships.properties} - ${key}::text`,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(relationships.modelId, removed.modelId),
                eq(relationships.type, "ComponentExchange"),
                sql`${relationships.properties}->>${key}::text = ${removed.id}`,
              ),
            );
        }
      }
      return true;
    });
  }
}
