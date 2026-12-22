"use server";

import { and, eq, sql } from "drizzle-orm";
import { updateTag } from "next/cache";
import { withAuth } from "@/modules/auth/presentation/with-auth";
import type { RelationshipProperties } from "../../domain/entities/relationship";
import { SHORT_NAME_MAX_LENGTH } from "../../domain/policies/naming";
import { findAvailableCountedName } from "../../domain/policies/uniqueness";
import { db } from "../../infrastructure/persistence/drizzle/client";
import {
  elements,
  models,
  relationships,
} from "../../infrastructure/persistence/drizzle/schemas";
import { assertModelEditPermission } from "../assert-model-edit-permission";

const interfaceTypes: Record<string, string> = {
  SA: "SystemInterface",
  LA: "LogicalInterface",
  PA: "PhysicalInterface",
};

export const generateArchitectureInterface = withAuth(
  async (input: { modelId: string; exchangeId: string }) => {
    await assertModelEditPermission(input.modelId);
    const interfaceId = await db.transaction(async (tx) => {
      const [exchange] = await tx
        .select()
        .from(relationships)
        .where(
          and(
            eq(relationships.id, input.exchangeId),
            eq(relationships.modelId, input.modelId),
            eq(relationships.type, "ComponentExchange"),
          ),
        )
        .for("update");
      if (!exchange)
        throw new Error("Choose a component exchange from this model");
      const [model] = await tx
        .select()
        .from(models)
        .where(eq(models.id, exchange.modelId));
      const type = model && interfaceTypes[model.layer];
      if (!type) throw new Error("Interface generation requires SA, LA or PA");

      const [existing] = await tx
        .select()
        .from(elements)
        .where(
          and(
            eq(elements.modelId, exchange.modelId),
            eq(elements.type, type),
            sql`${elements.properties}->>'generatedFromExchangeId' = ${exchange.id}`,
          ),
        )
        .limit(1);
      const modelElements = await tx
        .select()
        .from(elements)
        .where(eq(elements.modelId, exchange.modelId));
      const validItemIds = new Set(
        modelElements
          .filter((element) => element.type.endsWith("ExchangeItem"))
          .map((item) => item.id),
      );
      const properties = exchange.properties as RelationshipProperties;
      const functionalIds = new Set(
        properties.allocatedFunctionalExchangeIds ?? [],
      );
      const functional = functionalIds.size
        ? (
            await tx
              .select()
              .from(relationships)
              .where(
                and(
                  eq(relationships.modelId, exchange.modelId),
                  eq(relationships.type, "FunctionalExchange"),
                ),
              )
          ).filter((value) => functionalIds.has(value.id))
        : [];
      const exchangeItemIds = [
        ...new Set([
          ...(properties.conveyedExchangeItemIds ?? []),
          ...functional.flatMap(
            (entry) =>
              (entry.properties as RelationshipProperties)
                .conveyedExchangeItemIds ?? [],
          ),
        ]),
      ].filter((id) => validItemIds.has(id));
      if (existing) {
        await tx
          .update(elements)
          .set({
            properties: sql`${elements.properties} || ${JSON.stringify({ exchangeItemIds })}::jsonb`,
            updatedAt: new Date(),
          })
          .where(eq(elements.id, existing.id));
        return existing.id;
      }

      const [contract] = await tx
        .insert(elements)
        .values({
          modelId: exchange.modelId,
          layer: model.layer,
          type,
          name: findAvailableCountedName(
            `${exchange.name} Interface`.slice(0, SHORT_NAME_MAX_LENGTH),
            modelElements.map((element) => element.name),
            { maxLength: SHORT_NAME_MAX_LENGTH },
          ),
          properties: {
            status: "DRAFT",
            generatedFromExchangeId: exchange.id,
            exchangeItemIds,
          },
        })
        .returning();
      await tx.insert(relationships).values([
        {
          modelId: model.id,
          type: "ProvidedInterface",
          name: "Provides interface",
          sourceElementId: exchange.sourceElementId,
          targetElementId: contract.id,
        },
        {
          modelId: model.id,
          type: "RequiredInterface",
          name: "Requires interface",
          sourceElementId: exchange.targetElementId,
          targetElementId: contract.id,
        },
      ]);
      return contract.id;
    });
    updateTag(`get-elements-by-model-id-${input.modelId}`);
    updateTag(`get-relationships-by-model-id-${input.modelId}`);
    return interfaceId;
  },
);
