import { resolveErrorMessage } from "@/modules/shared/utils/resolve-error-message";
import type { RelationshipProperties } from "../../domain/entities/relationship";
import type { RelationshipTypeValue } from "../../domain/value-objects/relationship-type";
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

      if (payload.properties !== undefined) {
        relationship.updateProperties({ ...payload.properties });
      }

      const response = await this.relationshipRepository.updateRelationship({
        modelId: payload.modelId,
        id: payload.id,
        name: payload.name !== undefined ? relationship.name : undefined,
        description:
          payload.description !== undefined
            ? relationship.description
            : undefined,
        properties:
          payload.properties !== undefined
            ? relationship.properties
            : undefined,
      });

      return response.toJSON();
    } catch (error) {
      throw new Error(
        resolveErrorMessage(error, "Error in update relationship"),
      );
    }
  }
}
