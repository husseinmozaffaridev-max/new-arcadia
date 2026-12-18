import type { IUseCase } from "@/modules/shared/application/interfaces/use-case";
import { resolveErrorMessage } from "@/modules/shared/utils/resolve-error-message";
import type { ElementProperties } from "../../domain/entities/element";
import {
  duplicateNameMessage,
  isDuplicateName,
} from "../../domain/policies/uniqueness";
import { canOwnArchitecturePort } from "../../domain/relationships/rules";
import type { IElementRepository } from "../ports/element";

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
  constructor(private readonly elementRepository: IElementRepository) {}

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

      if (isDuplicateName(payload.name, siblings, element.id)) {
        throw new Error(
          duplicateNameMessage("element", payload.name, "this layer"),
        );
      }

      element.rename(payload.name);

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

      element.updateProperties({ ...payload.properties });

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
