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
import { elements } from "../schemas/element";
import { DrizzleElementRepository } from "./element";
import { diagrams } from "../schemas/diagram";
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
  constructor(
    private readonly client: Pick<
      typeof db,
      "select" | "insert" | "update" | "transaction"
    > = db,
  ) {}

  async findRelationshipsByModelId(
    query: FindRelationshipsByModelIdQuery,
  ): Promise<Relationship[]> {
    const rows = await this.client
      .select()
      .from(relationships)
      .where(eq(relationships.modelId, query.modelId))
      .orderBy(relationships.createdAt, relationships.id);
    return rows.map(toRelationship);
  }

  async createRelationship(
    payload: CreateRelationshipPayload,
  ): Promise<Relationship> {
    const response = await this.client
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
    const response = await this.client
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
    return this.client.transaction(async (tx) => {
      const [selected] = await tx
        .select()
        .from(relationships)
        .where(eq(relationships.id, payload.id))
        .for("update");
      if (!selected) return false;
      const props = selected.properties as Record<string, unknown>;
      const shared =
        typeof props.capellaSemanticId === "string" &&
        !!props.capellaSemanticId &&
        typeof props.capellaType === "string" &&
        !!props.capellaType;
      const deleted = await tx
        .delete(relationships)
        .where(
          shared
            ? and(
                eq(relationships.modelId, selected.modelId),
                sql`${relationships.properties}->>'capellaSemanticId' = ${props.capellaSemanticId}`,
                sql`${relationships.properties}->>'capellaType' = ${props.capellaType}`,
              )
            : eq(relationships.id, selected.id),
        )
        .returning();
      const ids = sql.param(deleted.map((row) => row.id));
      await tx
        .update(diagrams)
        .set({
          viewport: sql`jsonb_set(${diagrams.viewport}, '{visibleRelationshipIds}',
          (${diagrams.viewport}->'visibleRelationshipIds') - ${ids}::text[])`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(diagrams.modelId, selected.modelId),
            sql`jsonb_typeof(${diagrams.viewport}->'visibleRelationshipIds') = 'array'
          AND (${diagrams.viewport}->'visibleRelationshipIds') ?| ${ids}::text[]`,
          ),
        );
      for (const removed of deleted) {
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
      }
      if (shared && selected.type.endsWith("Projection")) {
        const [box] = await tx
          .select({ id: elements.id })
          .from(elements)
          .where(
            and(
              eq(elements.modelId, selected.modelId),
              sql`${elements.properties}->>'capellaSemanticId' = ${props.capellaSemanticId}`,
              sql`${elements.properties}->>'capellaType' = ${props.capellaType}`,
            ),
          )
          .limit(1);
        if (box) await new DrizzleElementRepository(tx).removeElement(box);
      }
      return true;
    });
  }
}
