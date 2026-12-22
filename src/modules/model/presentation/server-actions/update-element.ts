"use server";

import { updateTag } from "next/cache";

import { withAuth } from "@/modules/auth/presentation/with-auth";
import {
  type UpdateElementResponse,
  UpdateElementUseCase,
} from "../../application/use-cases/update-element";
import {
  classDiagramRepository,
  elementRepository,
  relationshipRepository,
} from "../../infrastructure/persistence/drizzle/repositories";
import {
  UpdateElementDTO,
  type UpdateElementDTOProps,
} from "../dtos/update-element";

export const updateElement = withAuth(
  async (
    payload: UpdateElementDTOProps,
    { token },
  ): Promise<UpdateElementResponse> => {
    const dto = UpdateElementDTO.create(payload);

    const updateElementUseCase = new UpdateElementUseCase(
      elementRepository,
      relationshipRepository,
      classDiagramRepository,
    );

    const response = await updateElementUseCase.execute({
      payload: dto,
      context: { token },
    });

    updateTag(`get-elements-by-model-id-${response.modelId}`);
    if (response.properties.capellaSemanticId) {
      updateTag(`get-relationships-by-model-id-${response.modelId}`);
    }
    return response;
  },
);
