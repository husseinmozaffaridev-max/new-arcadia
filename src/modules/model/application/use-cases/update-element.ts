import type { IUseCase } from "@/modules/shared/application/interfaces/use-case";
import { resolveErrorMessage } from "@/modules/shared/utils/resolve-error-message";
import type { ElementProperties } from "../../domain/entities/element";
import { isArchitectureModeOrState } from "../../domain/policies/architecture-mode-state";
import {
  isControlKind,
  resolveChainGraph,
} from "../../domain/policies/chain-graph";
import {
  isExchangeDataType,
  isExchangeItemPayload,
} from "../../domain/policies/exchange-item-payload";
import {
  isExchangePathType,
  resolveExchangePath,
} from "../../domain/policies/exchange-path";
import {
  duplicateNameMessage,
  isDuplicateName,
} from "../../domain/policies/uniqueness";
import { canOwnArchitecturePort } from "../../domain/relationships/rules";
import type { IClassDiagramRepository } from "../ports/class-diagram";
import type { IElementRepository } from "../ports/element";
import type { IRelationshipRepository } from "../ports/relationship";

export type UpdateElementPayload = {
  payload: {
    id: string;
    name: string;
    description?: string;
    parentId?: string | null;
    properties?: ElementProperties;
  };
  context: {
    token: string;
  };
};

export type UpdateElementResponse = {
  id: string;
  modelId: string;
  name: string;
  description?: string;
  type: string;
  parentId?: string | null;
  updatedAt: string;
  createdAt: string;
  properties: ElementProperties;
};

/**
 * UpdateElementUseCase
 *
 * Business rules:
 * 1. المنت باید وجود داشته باشد
 * 2. نام اگر داده شود نمی‌تواند خالی باشد
 * 3. المنت deprecated نمی‌تواند به VALIDATED تغییر وضعیت دهد
 */
export class UpdateElementUseCase
  implements IUseCase<UpdateElementPayload, UpdateElementResponse>
{
  constructor(
    private readonly elementRepository: IElementRepository,
    private readonly relationshipRepository?: IRelationshipRepository,
    private readonly classRepository?: IClassDiagramRepository,
  ) {}

  async execute({
    payload,
  }: UpdateElementPayload): Promise<UpdateElementResponse> {
    try {
      const element = await this.elementRepository.findElementById({
        id: payload.id,
      });

      if (!element)
        throw new Error(`Element not found with id : ${payload.id}`);

      if (
        payload.properties?.status === "VALIDATED" &&
        element.isDeprecated()
      ) {
        throw new Error("Element is deprecated and can't update");
      }

      const siblings = await this.elementRepository.findElementsByModelId({
        modelId: element.modelId,
      });

      if (
        payload.name.trim() !== element.name &&
        isDuplicateName(
          payload.name,
          siblings.filter(
            (candidate) =>
              !element.properties.capellaSemanticId ||
              candidate.properties.capellaSemanticId !==
                element.properties.capellaSemanticId,
          ),
          element.id,
        )
      ) {
        throw new Error(
          duplicateNameMessage("element", payload.name, "this layer"),
        );
      }

      if (
        payload.properties?.controlKind !== undefined &&
        (element.type.value !== "PhysicalControlNode" ||
          !isControlKind(payload.properties.controlKind))
      ) {
        throw new Error(
          "Choose AND, OR or ITERATE for a physical control node",
        );
      }
      if (
        payload.name !== "" ||
        element.name !== "" ||
        element.type.value !== "PhysicalControlNode"
      ) {
        element.rename(payload.name);
      }

      if (element.type.isPort() && payload.parentId === null) {
        throw new Error("A port requires an owning element");
      }
      if (payload.parentId) {
        if (payload.parentId === element.id) {
          throw new Error("An element cannot contain itself");
        }
        const parent = await this.elementRepository.findElementById({
          id: payload.parentId,
        });
        if (!parent)
          throw new Error(`Parent element "${payload.parentId}" not found`);
        if (
          parent.modelId !== element.modelId ||
          !parent.layer.equals(element.layer)
        ) {
          throw new Error("Parent element must be in the same model and layer");
        }
        if (
          element.type.isPort() &&
          !canOwnArchitecturePort(element.type.value, parent.type.value)
        ) {
          throw new Error("This element cannot own the selected port type");
        }
        if (
          parent.type.isPort() ||
          (parent.type.isActor() && !element.type.isPort())
        ) {
          throw new Error(
            "Actors cannot be decomposed or contain child elements",
          );
        }
        if (
          element.type.value === "OperationalActivity" &&
          parent.type.value !== "OperationalActivity"
        ) {
          throw new Error(
            "An operational activity can only be contained by another operational activity",
          );
        }
        if (
          element.type.isActor() &&
          !(
            element.type.value === "OperationalActor" &&
            parent.type.value === "OperationalEntity"
          )
        ) {
          throw new Error(
            "Only an operational actor may be contained by an operational entity",
          );
        }
        const elementsById = new Map(
          siblings.map((sibling) => [sibling.id, sibling]),
        );
        let ancestorId: string | null = parent.id;
        const visited = new Set<string>();
        while (ancestorId && !visited.has(ancestorId)) {
          if (ancestorId === element.id) {
            throw new Error(
              "An element cannot be placed inside its descendant",
            );
          }
          visited.add(ancestorId);
          ancestorId = elementsById.get(ancestorId)?.parentId ?? null;
        }
      }

      element.updateDescription(payload.description);

      const path = payload.properties?.exchangePath;
      if (path !== undefined) {
        if (
          !isExchangePathType(element.type.value) ||
          !Array.isArray(path) ||
          path.some((id) => typeof id !== "string") ||
          !this.relationshipRepository
        ) {
          throw new Error(
            "An exchange path belongs to an operational process or functional chain",
          );
        }
        const exchanges =
          await this.relationshipRepository.findRelationshipsByModelId({
            modelId: element.modelId,
          });
        const resolved = resolveExchangePath(
          path,
          siblings.map((sibling) => sibling.toJSON()),
          exchanges.map((exchange) => exchange.toJSON()),
          element.layer.value === "OA",
        );
        if (!resolved)
          throw new Error(
            "Select a continuous sequence of exchanges from this model",
          );
      }
      if (
        payload.properties?.partDefinitionId !== undefined ||
        payload.properties?.definitionPortId !== undefined
      ) {
        throw new Error(
          "Part definition references are set when the part is created",
        );
      }
      const modeIds = payload.properties?.availableInModes;
      if (
        modeIds !== undefined &&
        (!element.type.isFunction() ||
          !Array.isArray(modeIds) ||
          modeIds.some(
            (id) =>
              !siblings.some(
                (candidate) =>
                  candidate.id === id &&
                  isArchitectureModeOrState(candidate.type.value),
              ),
          ))
      ) {
        throw new Error(
          "Assign functions or activities to modes and states from this model",
        );
      }
      const graph = payload.properties?.chainGraph;
      if (graph !== undefined) {
        if (
          !isExchangePathType(element.type.value) ||
          !this.relationshipRepository
        ) {
          throw new Error(
            "A sequence graph belongs to a process or functional chain",
          );
        }
        const exchanges =
          await this.relationshipRepository.findRelationshipsByModelId({
            modelId: element.modelId,
          });
        const modelElements = siblings.map((sibling) =>
          sibling.id === element.id
            ? {
                ...sibling.toJSON(),
                properties: { ...sibling.properties, chainGraph: graph },
              }
            : sibling.toJSON(),
        );
        if (
          !resolveChainGraph(
            element.id,
            modelElements,
            exchanges.map((exchange) => exchange.toJSON()),
          )
        ) {
          throw new Error(
            "Check the graph for missing references, invalid sequence links, or recursive chains",
          );
        }
      }
      const exchangePayload = payload.properties?.exchangeItemPayload;
      if (exchangePayload !== undefined) {
        if (
          !element.type.value.endsWith("ExchangeItem") ||
          !this.classRepository
        ) {
          throw new Error("Typed fields belong to an exchange item");
        }
        const types = await this.classRepository.findElementsByModelId({
          modelId: element.modelId,
          layer: element.layer.value,
        });
        const dataTypeIds = new Set(
          types
            .filter((candidate) =>
              isExchangeDataType(candidate.elementType.value),
            )
            .map((candidate) => candidate.id),
        );
        if (!isExchangeItemPayload(exchangePayload, dataTypeIds)) {
          throw new Error(
            "Check exchange item fields, data types, and multiplicities",
          );
        }
      }
      const itemIds = payload.properties?.exchangeItemIds;
      if (
        itemIds !== undefined &&
        (element.type.category !== "interface" ||
          !Array.isArray(itemIds) ||
          itemIds.some(
            (id) =>
              !siblings.some(
                (item) =>
                  item.id === id && item.type.value.endsWith("ExchangeItem"),
              ),
          ))
      ) {
        throw new Error(
          "Select exchange items from the same model for the interface",
        );
      }
      element.updateProperties({
        ...payload.properties,
        ...(itemIds === undefined
          ? {}
          : { exchangeItemIds: [...new Set(itemIds)] }),
      });

      const response = await this.elementRepository.updateElement({
        id: payload.id,
        name: element.name,
        description: element.description,
        parentId: payload.parentId,
        properties: element.properties,
      });

      return response.toJSON();
    } catch (error) {
      throw new Error(resolveErrorMessage(error, "Error in update element"));
    }
  }
}
