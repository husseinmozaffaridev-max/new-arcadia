import { and, eq, inArray, or, sql } from "drizzle-orm";
import type {
  CreateElementPayload,
  FindChildElementsQuery,
  FindElementsByIdQuery,
  FindElementsByLayerQuery,
  FindElementsByModelIdQuery,
  FindRootElementsQuery,
  IElementRepository,
  RemoveElementPayload,
  UpdateElementPayload,
} from "@/modules/model/application/ports/element";
import {
  type ElementProperties,
  ModelElement,
} from "@/modules/model/domain/entities/element";
import { ElementType } from "@/modules/model/domain/value-objects/element-type";
import { planOccurrenceReparent } from "../../../../domain/policies/occurrence-ownership";
import { SHORT_NAME_MAX_LENGTH } from "../../../../domain/policies/naming";
import { findAvailableCountedName } from "../../../../domain/policies/uniqueness";
import { db } from "../client";
import { diagrams } from "../schemas/diagram";
import { relationships } from "../schemas/relationship";
import { elements } from "../schemas/element";

type ElementRow = typeof elements.$inferSelect;

function toElement(row: ElementRow): ModelElement {
  return ModelElement.reconstitute({
    id: row.id,
    modelId: row.modelId,
    type: row.type,
    name: row.name,
    layer: row.layer,
    parentId: row.parentId,
    description: row.description,
    properties: row.properties as ElementProperties,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}

const definitionPortTypes = ["PhysicalComponentPort", "PhysicalLinkPort"];
const partTypes = ["PhysicalPart", "PhysicalNodePart", "PhysicalActorPart"];
type ElementClient = Pick<
  typeof db,
  "query" | "select" | "insert" | "update" | "delete" | "transaction"
>;

export class DrizzleElementRepository implements IElementRepository {
  constructor(private readonly client: ElementClient = db) {}

  async findElementsByLayer(
    query: FindElementsByLayerQuery,
  ): Promise<ModelElement[]> {
    const rows = await this.client
      .select()
      .from(elements)
      .where(eq(elements.modelId, query.modelId));

    return rows.filter((r) => r.layer === query.layer.value).map(toElement);
  }

  async findChildElements(
    query: FindChildElementsQuery,
  ): Promise<ModelElement[]> {
    const rows = await this.client
      .select()
      .from(elements)
      .where(eq(elements.parentId, query.parentId));

    return rows.map(toElement);
  }

  async findRootElements(
    query: FindRootElementsQuery,
  ): Promise<ModelElement[]> {
    const rows = await this.client
      .select()
      .from(elements)
      .where(eq(elements.modelId, query.modelId));
    return rows.filter((r) => r.parentId === null).map(toElement);
  }

  async findElementsByModelId(
    query: FindElementsByModelIdQuery,
  ): Promise<ModelElement[]> {
    const rows = await this.client
      .select()
      .from(elements)
      .where(eq(elements.modelId, query.modelId));
    return rows.map(toElement);
  }

  async findElementById(
    query: FindElementsByIdQuery,
  ): Promise<ModelElement | null> {
    const row = await this.client.query.elements.findFirst({
      where: eq(elements.id, query.id),
    });
    return row ? toElement(row) : null;
  }

  async createElement(payload: CreateElementPayload): Promise<ModelElement> {
    return this.client.transaction(async (tx) => {
      const isDefinitionPort =
        payload.parentId && definitionPortTypes.includes(payload.type);
      if (isDefinitionPort && payload.parentId) {
        await tx
          .select({ id: elements.id })
          .from(elements)
          .where(eq(elements.id, payload.parentId))
          .for("update");
      }
      const [row] = await tx
        .insert(elements)
        .values({
          parentId: payload.parentId ?? null,
          modelId: payload.modelId,
          type: payload.type,
          name: payload.name,
          layer: payload.layer,
          description: payload.description ?? "",
          properties: { status: "DRAFT", ...(payload.properties ?? {}) },
        })
        .returning();
      if (!row) throw new Error("Failed to create element");

      if (isDefinitionPort) {
        const parts = await tx
          .select({ id: elements.id })
          .from(elements)
          .where(
            and(
              eq(elements.modelId, row.modelId),
              inArray(elements.type, partTypes),
              sql`${elements.properties}->>'partDefinitionId' = ${row.parentId}`,
            ),
          );
        if (parts.length) {
          const used = (
            await tx
              .select({ name: elements.name })
              .from(elements)
              .where(eq(elements.modelId, row.modelId))
          ).map((element) => element.name);
          const copies = parts.map((part) => {
            const name = findAvailableCountedName(row.name, used, {
              maxLength: SHORT_NAME_MAX_LENGTH,
            });
            used.push(name);
            return {
              modelId: row.modelId,
              name,
              layer: row.layer,
              type: row.type,
              parentId: part.id,
              description: row.description,
              properties: {
                ...(row.properties as ElementProperties),
                definitionPortId: row.id,
              },
            };
          });
          await tx.insert(elements).values(copies);
        }
      }
      return toElement(row);
    });
  }

  async updateElement(payload: UpdateElementPayload): Promise<ModelElement> {
    return this.client.transaction(async (tx) => {
      if (payload.parentId !== undefined) {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(model_id::text, 0))
          FROM elements WHERE id = ${payload.id}`);
      }
      const [existing] = await tx
        .select()
        .from(elements)
        .where(eq(elements.id, payload.id))
        .for("update");
      if (!existing)
        throw new Error(`Element not found with id : ${payload.id}`);
      const properties = {
        ...(existing.properties as ElementProperties),
        ...payload.properties,
      };
      const inherited = and(
        eq(elements.modelId, existing.modelId),
        sql`${elements.properties}->>'definitionPortId' = ${existing.id}`,
      );
      const isPort = definitionPortTypes.includes(existing.type);
      if (
        isPort &&
        payload.parentId !== undefined &&
        payload.parentId !== existing.parentId
      ) {
        const [copy] = await tx
          .select({ id: elements.id })
          .from(elements)
          .where(inherited)
          .limit(1);
        if (copy)
          throw new Error(
            "A port inherited by parts must remain on its definition",
          );
      }
      const now = new Date();
      if (
        payload.parentId !== undefined &&
        payload.parentId !== existing.parentId &&
        (existing.properties as ElementProperties).capellaSemanticId
      ) {
        const modelRows = await tx
          .select({
            id: elements.id,
            properties: sql`jsonb_build_object('capellaSemanticId', ${elements.properties}->'capellaSemanticId',
              'capellaType', ${elements.properties}->'capellaType',
              'capellaRepresentationId', ${elements.properties}->'capellaRepresentationId')`,
            parentId: elements.parentId,
          })
          .from(elements)
          .where(eq(elements.modelId, existing.modelId))
          .orderBy(elements.id);
        const moves = planOccurrenceReparent(
          modelRows,
          existing.id,
          payload.parentId,
        );
        for (const [id, parentId] of moves) {
          if (id !== existing.id)
            await tx
              .update(elements)
              .set({ parentId, updatedAt: now })
              .where(eq(elements.id, id));
        }
      }
      const [updated] = await tx
        .update(elements)
        .set({
          name: payload.name,
          properties,
          description: payload.description ?? existing.description,
          ...(payload.parentId !== undefined && { parentId: payload.parentId }),
          updatedAt: now,
        })
        .where(eq(elements.id, payload.id))
        .returning();
      if (!updated)
        throw new Error(`Element not found with id : ${payload.id}`);
      if (isPort && !properties.definitionPortId) {
        const inheritedProperties = {
          portDirection: properties.portDirection ?? null,
        };
        await tx
          .update(elements)
          .set({
            description: updated.description,
            properties: sql`${elements.properties} || ${JSON.stringify(inheritedProperties)}::jsonb`,
            updatedAt: now,
          })
          .where(inherited);
      }
      return toElement(updated);
    });
  }

  async removeElement(payload: RemoveElementPayload): Promise<boolean> {
    const portTypes = ElementType.all()
      .filter((type) => type.isPort())
      .map((type) => type.value);
    return this.client.transaction(async (tx) => {
      const [element] = await tx
        .select()
        .from(elements)
        .where(eq(elements.id, payload.id))
        .for("update");
      if (!element) return false;
      const props = element.properties as Record<string, unknown>;
      const matchOccurrence = (table: typeof elements | typeof relationships) =>
        and(
          eq(table.modelId, element.modelId),
          sql`${table.properties}->>'capellaSemanticId' = ${props.capellaSemanticId}`,
          sql`${table.properties}->>'capellaType' = ${props.capellaType}`,
        );
      const shared =
        typeof props.capellaSemanticId === "string" &&
        !!props.capellaSemanticId &&
        typeof props.capellaType === "string" &&
        !!props.capellaType;
      const ids = shared
        ? (
            await tx
              .select({ id: elements.id })
              .from(elements)
              .where(matchOccurrence(elements))
          ).map((row) => row.id)
        : [element.id];
      const [part] = await tx
        .select({ id: elements.id })
        .from(elements)
        .where(
          and(
            eq(elements.modelId, element.modelId),
            inArray(elements.type, partTypes),
            inArray(sql`${elements.properties}->>'partDefinitionId'`, ids),
          ),
        )
        .limit(1);
      if (part)
        throw new Error(
          "Remove the physical parts before deleting their definition",
        );
      if (shared)
        await tx.delete(relationships).where(matchOccurrence(relationships));
      const removed = await tx
        .delete(elements)
        .where(
          or(
            inArray(elements.id, ids),
            and(
              inArray(elements.parentId, ids),
              inArray(elements.type, portTypes),
            ),
            and(
              eq(elements.modelId, element.modelId),
              inArray(elements.type, definitionPortTypes),
              inArray(sql`${elements.properties}->>'definitionPortId'`, ids),
            ),
          ),
        )
        .returning({ id: elements.id });
      const removedIds = removed.map((row) => row.id);
      await tx
        .update(elements)
        .set({ parentId: null, updatedAt: new Date() })
        .where(
          and(
            eq(elements.modelId, element.modelId),
            inArray(elements.parentId, removedIds),
          ),
        );
      await tx
        .update(diagrams)
        .set({
          elementLayouts: sql`ARRAY(SELECT layout FROM unnest(${diagrams.elementLayouts}) WITH ORDINALITY AS item(layout, ordinal)
          WHERE NOT (${inArray(sql`layout->>'elementId'`, removedIds)}) ORDER BY ordinal)`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(diagrams.modelId, element.modelId),
            sql`EXISTS (SELECT 1 FROM unnest(${diagrams.elementLayouts}) AS layout WHERE ${inArray(sql`layout->>'elementId'`, removedIds)})`,
          ),
        );
      return true;
    });
  }
}
