import { describe, expect, it } from "vitest";
import { Relationship } from "../../domain/entities/relationship";
import { UpdateRelationshipDTO } from "../../presentation/dtos/update-relationship";
import type { IRelationshipRepository } from "../ports/relationship";
import { UpdateRelationshipUseCase } from "./update-relationship";

function makeRepo(initial: Relationship): IRelationshipRepository {
  let stored = initial;
  return {
    async findRelationshipsByModelId() {
      return [stored];
    },
    async createRelationship() {
      return stored;
    },
    async updateRelationship(payload) {
      stored = Relationship.reconstitute({
        id: stored.id,
        modelId: stored.modelId,
        type: stored.type.value,
        sourceElementId: stored.sourceElementId,
        targetElementId: stored.targetElementId,
        name: payload.name ?? stored.name,
        description:
          payload.description !== undefined
            ? payload.description
            : (stored.description ?? ""),
        properties: payload.properties ?? { ...stored.properties },
        createdAt: stored.createdAt.toISOString(),
        updatedAt: new Date().toISOString(),
      });
      return stored;
    },
    async removeRelationship() {
      return true;
    },
  };
}

describe("UpdateRelationshipDTO & UpdateRelationshipUseCase", () => {
  it("updates FunctionalExchange name and description independently and allows clearing description", async () => {
    const initial = Relationship.create({
      id: "rel-1",
      modelId: "model-1",
      type: "FunctionalExchange",
      sourceElementId: "fn-1",
      targetElementId: "fn-2",
      name: "Initial Exchange",
      description: "Initial description",
    });

    const useCase = new UpdateRelationshipUseCase(makeRepo(initial));

    // Update name only without wiping description
    const dtoNameOnly = UpdateRelationshipDTO.create({
      id: "rel-1",
      modelId: "model-1",
      name: "Telemetry Stream",
    });
    const afterName = await useCase.execute({
      payload: dtoNameOnly,
      context: { token: "t" },
    });
    expect(afterName.name).toBe("Telemetry Stream");
    expect(afterName.description).toBe("Initial description");

    // Update description only without requiring name
    const dtoDescOnly = UpdateRelationshipDTO.create({
      id: "rel-1",
      modelId: "model-1",
      description: "Sends sensor telemetry every 100ms",
    });
    const afterDesc = await useCase.execute({
      payload: dtoDescOnly,
      context: { token: "t" },
    });
    expect(afterDesc.name).toBe("Telemetry Stream");
    expect(afterDesc.description).toBe("Sends sensor telemetry every 100ms");

    // Clear description explicitly with empty string
    const dtoClearDesc = UpdateRelationshipDTO.create({
      id: "rel-1",
      modelId: "model-1",
      description: "   ",
    });
    expect(dtoClearDesc.description).toBe("");
    const afterClear = await useCase.execute({
      payload: dtoClearDesc,
      context: { token: "t" },
    });
    expect(afterClear.name).toBe("Telemetry Stream");
    expect(afterClear.description).toBe("");
  });
});
