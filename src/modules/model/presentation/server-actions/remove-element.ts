"use server";

import { updateTag } from "next/cache";
import { assertModelEditPermission } from "../assert-model-edit-permission";
import { withAuth } from "@/modules/auth/presentation/with-auth";
import { RemoveElementUseCase } from "../../application/use-cases/remove-element";
import { elementRepository } from "../../infrastructure/persistence/drizzle/repositories";

export const removeElement = withAuth(
  async (id: string, { token }): Promise<boolean> => {
    if (!id) {
      throw new Error("Element id is required");
    }

    const element = await elementRepository.findElementById({ id });
    if (!element) throw new Error("Element not found");
    await assertModelEditPermission(element.modelId);
    const removeElementUseCase = new RemoveElementUseCase(elementRepository);

    const response = await removeElementUseCase.execute({
      payload: { id },
      context: { token },
    });

    updateTag(`get-elements-by-model-id-${element.modelId}`);
    updateTag(`get-relationships-by-model-id-${element.modelId}`);
    updateTag(`diagram-layouts-${element.modelId}`);
    return response;
  },
);
