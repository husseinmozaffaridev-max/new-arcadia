import { resolveErrorMessage } from "@/modules/shared/utils/resolve-error-message";
import type { RelationshipProperties } from "../../domain/entities/relationship";
import type { RelationshipTypeValue } from "../../domain/value-objects/relationship-type";
import type { IElementRepository } from "../ports/element";
import type { IRelationshipRepository } from "../ports/relationship";

export type UpdateRelationshipPayload = {
  payload: {
    id: string;
    modelId: string;
    name?: string;
    description?: string;
    properties?: RelationshipProperties;
  };
  context: {
    token: string;
  };
};

export type UpdateRelationshipResponse = {
  id: string;
  modelId: string;
  name: string;
  description?: string;
  sourceElementId: string;
  targetElementId: string;
  updatedAt: string;
  createdAt: string;
  type: RelationshipTypeValue;
  properties: RelationshipProperties;
};

/**
 * UpdateRelationshipUseCase
 *
 * Business rules:
 * 1. رابطه باید وجود داشته باشد
 * 2. نوع رابطه قابل تغییر نیست (بعد از ایجاد ثابت است)
 */
export class UpdateRelationshipUseCase {
  constructor(
    private readonly relationshipRepository: IRelationshipRepository,
    private readonly elementRepository?: IElementRepository,
  ) {}

  async execute({
    payload,
  }: UpdateRelationshipPayload): Promise<UpdateRelationshipResponse> {
    try {
      const relationships =
        await this.relationshipRepository.findRelationshipsByModelId({
          modelId: payload.modelId,
        });

      const relationship = relationships.find((r) => r.id === payload.id);

      if (!relationship)
        throw new Error(`Relationship not found with id : ${payload.id}`);

      if (payload.name !== undefined) {
        relationship.rename(payload.name);
      }

      if (payload.description !== undefined) {
        relationship.updateDescription(payload.description);
      }

      const allocated = payload.properties?.allocatedFunctionalExchangeIds;
      if (allocated !== undefined) {
        if (
          relationship.type.value !== "ComponentExchange" ||
          !Array.isArray(allocated) ||
          allocated.some(
            (id) =>
              !relationships.some(
                (candidate) =>
                  candidate.id === id &&
                  candidate.type.value === "FunctionalExchange",
              ),
          )
        ) {
          throw new Error(
            "Select functional exchanges from the same model for a component exchange",
          );
        }
        payload = {
          ...payload,
          properties: {
            ...payload.properties,
            allocatedFunctionalExchangeIds: [...new Set(allocated)],
          },
        };
      }

      const items = payload.properties?.conveyedExchangeItemIds;
      if (items !== undefined) {
        const elements = await this.elementRepository?.findElementsByModelId({
          modelId: payload.modelId,
        });
        if (
          !["FunctionalExchange", "ComponentExchange"].includes(
            relationship.type.value,
          ) ||
          !Array.isArray(items) ||
          !elements ||
          items.some(
            (id) =>
              !elements.some(
                (item) =>
                  item.id === id && item.type.value.endsWith("ExchangeItem"),
              ),
          )
        ) {
          throw new Error("Select exchange items from the same model");
        }
        payload = {
          ...payload,
          properties: {
            ...payload.properties,
            conveyedExchangeItemIds: [...new Set(items)],
          },
        };
      }
      const sourceDeployment = payload.properties?.sourceDeploymentId;
      const targetDeployment = payload.properties?.targetDeploymentId;
      if (sourceDeployment !== undefined || targetDeployment !== undefined) {
        if (
          relationship.type.value !== "ComponentExchange" ||
          !this.elementRepository
        ) {
          throw new Error(
            "Deployment context belongs to a physical component exchange",
          );
        }
        const elements = await this.elementRepository.findElementsByModelId({
          modelId: payload.modelId,
        });
        const byId = new Map(elements.map((element) => [element.id, element]));
        for (const [deploymentId, endpointId] of [
          [sourceDeployment, relationship.sourceElementId],
          [targetDeployment, relationship.targetElementId],
        ] as const) {
          if (deploymentId === null || deploymentId === undefined) continue;
          const endpoint = byId.get(endpointId);
          const deployment = relationships.find(
            (candidate) => candidate.id === deploymentId,
          );
          const ownerId = endpoint?.type.isPort()
            ? endpoint.parentId
            : endpoint?.id;
          if (
            !endpoint ||
            endpoint.layer.value !== "PA" ||
            deployment?.type.value !== "DeploymentLink" ||
            deployment.sourceElementId !== ownerId
          ) {
            throw new Error(
              "Choose a deployment of the component that owns the endpoint",
            );
          }
        }
      }

      const response = await this.relationshipRepository.updateRelationship({
        modelId: payload.modelId,
        id: payload.id,
        name: payload.name !== undefined ? relationship.name : undefined,
        description:
          payload.description !== undefined
            ? relationship.description
            : undefined,
        properties: payload.properties,
      });

      return response.toJSON();
    } catch (error) {
      throw new Error(
        resolveErrorMessage(error, "Error in update relationship"),
      );
    }
  }
}
