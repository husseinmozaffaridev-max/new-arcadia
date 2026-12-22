"use server";

import { updateTag } from "next/cache";

import { withAuth } from "@/modules/auth/presentation/with-auth";
import {
  type UpdateRelationshipResponse,
  UpdateRelationshipUseCase,
} from "../../application/use-cases/update-relationship";
import {
  elementRepository,
  relationshipRepository,
} from "../../infrastructure/persistence/drizzle/repositories";
import {
  UpdateRelationshipDTO,
  type UpdateRelationshipDTOProps,
} from "../dtos/update-relationship";

export const updateRelationship = withAuth(
  async (
    payload: UpdateRelationshipDTOProps,
    { token },
  ): Promise<UpdateRelationshipResponse> => {
    const dto = UpdateRelationshipDTO.create(payload);

    const updateRelationshipUseCase = new UpdateRelationshipUseCase(
      relationshipRepository,
      elementRepository,
    );

    const response = await updateRelationshipUseCase.execute({
      payload: dto,
      context: { token },
    });

    updateTag(`get-relationships-by-model-id-${response.modelId}`);
    if (response.properties.capellaSemanticId) {
      updateTag(`get-elements-by-model-id-${response.modelId}`);
    }
    return response;
  },
);
