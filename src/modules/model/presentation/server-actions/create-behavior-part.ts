"use server";

import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { updateTag } from "next/cache";
import { withAuth } from "@/modules/auth/presentation/with-auth";
import { SHORT_NAME_MAX_LENGTH } from "../../domain/policies/naming";
import { findAvailableCountedName } from "../../domain/policies/uniqueness";
import { db } from "../../infrastructure/persistence/drizzle/client";
import { elements } from "../../infrastructure/persistence/drizzle/schemas";

import { assertModelEditPermission } from "../assert-model-edit-permission";

export const createBehaviorPart = withAuth(
  async (input: { modelId: string; definitionId: string }) => {
    await assertModelEditPermission(input.modelId);
    const partId = await db.transaction(async (tx) => {
      const [definition] = await tx
        .select()
        .from(elements)
        .where(
          and(
            eq(elements.id, input.definitionId),
            eq(elements.modelId, input.modelId),
            eq(elements.layer, "PA"),
            inArray(elements.type, [
              "PhysicalComponent",
              "PhysicalNode",
              "PhysicalActor",
            ]),
          ),
        )
        .for("update");
      if (!definition)
        throw new Error("Choose a physical definition in this model");
      const modelElements = await tx
        .select()
        .from(elements)
        .where(eq(elements.modelId, input.modelId));
      const names = new Set(modelElements.map((element) => element.name));
      const nameFor = (requested: string) => {
        const name = findAvailableCountedName(
          requested.slice(0, SHORT_NAME_MAX_LENGTH),
          [...names],
          { maxLength: SHORT_NAME_MAX_LENGTH },
        );
        names.add(name);
        return name;
      };
      const id = randomUUID();
      await tx.insert(elements).values([
        {
          id,
          modelId: input.modelId,
          layer: "PA",
          type:
            definition.type === "PhysicalNode"
              ? "PhysicalNodePart"
              : definition.type === "PhysicalActor"
                ? "PhysicalActorPart"
                : "PhysicalPart",
          name: nameFor(`${definition.name} Part`),
          properties: { status: "DRAFT", partDefinitionId: definition.id },
        },
        ...modelElements
          .filter(
            (element) =>
              element.parentId === definition.id &&
              ["PhysicalComponentPort", "PhysicalLinkPort"].includes(
                element.type,
              ),
          )
          .map((port) => ({
            modelId: input.modelId,
            layer: "PA",
            type: port.type,
            name: nameFor(port.name),
            description: port.description,
            parentId: id,
            properties: {
              ...(port.properties as Record<string, unknown>),
              status: "DRAFT",
              definitionPortId: port.id,
            },
          })),
      ]);
      return id;
    });
    updateTag(`get-elements-by-model-id-${input.modelId}`);
    return partId;
  },
);
