import type { IUseCase } from "@/modules/shared/application/interfaces/use-case";
import { resolveErrorMessage } from "@/modules/shared/utils/resolve-error-message";
import type { RelationshipProperties } from "../../domain/entities/relationship";
import { ConnectionPolicy } from "../../domain/policies/connection";
import { canOwnArchitecturePort } from "../../domain/relationships/rules";
import { ElementType } from "../../domain/value-objects/element-type";
import {
  RelationshipType,
  type RelationshipTypeValue,
} from "../../domain/value-objects/relationship-type";
import type { IDiagramRepository } from "../ports/diagram";
import type { IElementRepository } from "../ports/element";
import type { IRelationshipRepository } from "../ports/relationship";

export type ConnectElementsPayload = {
  payload: {
    modelId: string;
    diagramId?: string;
    sourceElementId: string;
    targetElementId: string;
    relationshipType: RelationshipTypeValue;
    name?: string;
    description?: string;
    properties?: RelationshipProperties;
  };
  context: {
    token: string;
  };
};

export type ConnectElementsResponse = {
  id: string;
  modelId: string;
  name: string;
  description?: string;
  sourceElementId: string;
  targetElementId: string;
  type: RelationshipTypeValue;
  updatedAt: string;
  createdAt: string;
  properties: RelationshipProperties;
};

export class ConnectElementsUseCase
  implements IUseCase<ConnectElementsPayload, ConnectElementsResponse>
{
  constructor(
    private readonly elementRepository: IElementRepository,
    private readonly relationshipRepository: IRelationshipRepository,
    private readonly diagramRepository?: IDiagramRepository,
  ) {}

  async execute({
    payload,
  }: ConnectElementsPayload): Promise<ConnectElementsResponse> {
    try {
      const [source, target, diagram] = await Promise.all([
        this.elementRepository.findElementById({
          id: payload.sourceElementId,
        }),
        this.elementRepository.findElementById({
          id: payload.targetElementId,
        }),
        payload.diagramId && this.diagramRepository
          ? this.diagramRepository.findById({ id: payload.diagramId })
          : null,
      ]);

      if (!source)
        throw new Error(
          `Element source not found : ${payload.sourceElementId}`,
        );
      if (!target)
        throw new Error(
          `Element target not found : ${payload.targetElementId}`,
        );

      if (
        source.modelId !== payload.modelId ||
        target.modelId !== payload.modelId ||
        !source.layer.equals(target.layer)
      ) {
        throw new Error(
          "Both relationship endpoints must belong to the selected model and layer; use a trace link between layers.",
        );
      }

      const sourceType = ElementType.from(source.type.value);
      const targetType = ElementType.from(target.type.value);
      const relationshipType = RelationshipType.from(payload.relationshipType);

      if (
        payload.diagramId &&
        (!diagram || diagram.modelId !== payload.modelId)
      ) {
        throw new Error("Diagram must belong to the selected model");
      }
      const diagramType = diagram?.type.value;
      if (
        (diagramType === "SAB" ||
          diagramType === "LAB" ||
          diagramType === "PAB") &&
        ConnectionPolicy.usesPortEndpoints(relationshipType.value) &&
        (!sourceType.isPort() || !targetType.isPort())
      ) {
        throw new Error(
          "Select compatible ports to create this exchange or link",
        );
      }
      if (
        (diagramType === "SAB" ||
          diagramType === "LAB" ||
          diagramType === "PAB") &&
        ConnectionPolicy.usesInterfaceContract(relationshipType.value) &&
        targetType.category !== "interface"
      ) {
        throw new Error("Select an Interface contract as the target");
      }
      if (source.id === target.id)
        throw new Error("A relationship requires distinct endpoints");
      for (const endpoint of [source, target]) {
        if (!endpoint.type.isPort()) continue;
        const owner = endpoint.parentId
          ? await this.elementRepository.findElementById({
              id: endpoint.parentId,
            })
          : null;
        if (
          !owner ||
          owner.modelId !== payload.modelId ||
          !owner.layer.equals(endpoint.layer) ||
          !canOwnArchitecturePort(endpoint.type.value, owner.type.value)
        ) {
          throw new Error(
            "A relationship port must belong to a compatible element",
          );
        }
      }

      // Policy validation — throws ConnectionNotAllowedError if invalid
      ConnectionPolicy.assertAllowed(sourceType, targetType, relationshipType);

      if (relationshipType.value === "DeploymentLink") {
        const relationships =
          await this.relationshipRepository.findRelationshipsByModelId({
            modelId: payload.modelId,
          });
        const hosts = [target.id];
        const visited = new Set<string>();
        for (const host of hosts) {
          if (host === source.id)
            throw new Error("A deployment cannot create a cycle");
          if (visited.has(host)) continue;
          visited.add(host);
          for (const relationship of relationships) {
            if (
              relationship.type.value === "DeploymentLink" &&
              relationship.sourceElementId === host
            ) {
              hosts.push(relationship.targetElementId);
            }
          }
        }
      }

      if (payload.properties?.allocatedFunctionalExchangeIds !== undefined) {
        throw new Error(
          "Allocate functional exchanges after creating the component exchange",
        );
      }
      if (
        payload.properties?.sourceDeploymentId !== undefined ||
        payload.properties?.targetDeploymentId !== undefined
      ) {
        throw new Error(
          "Assign deployment endpoints after creating the exchange",
        );
      }
      const items = payload.properties?.conveyedExchangeItemIds;
      if (items !== undefined) {
        const elements = await this.elementRepository.findElementsByModelId({
          modelId: payload.modelId,
        });
        if (
          !["FunctionalExchange", "ComponentExchange"].includes(
            relationshipType.value,
          ) ||
          !Array.isArray(items) ||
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
      }
      const response = await this.relationshipRepository.createRelationship({
        modelId: payload.modelId,
        type: relationshipType,
        sourceElementId: payload.sourceElementId,
        targetElementId: payload.targetElementId,
        name: payload.name ?? "",
        description: payload.description ?? "",
        properties: payload.properties,
      });

      return response.toJSON();
    } catch (error) {
      throw new Error(resolveErrorMessage(error, "Error in connect elements "));
    }
  }
}
