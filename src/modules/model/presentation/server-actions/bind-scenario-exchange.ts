"use server";

import { withAuth } from "@/modules/auth/presentation/with-auth";
import {
  scenarioExchangeCandidates,
  scenarioParticipant,
} from "../../domain/policies/scenario-exchange";
import {
  elementRepository,
  lifelineRepository,
  messageRepository,
  relationshipRepository,
  scenarioRepository,
} from "../../infrastructure/persistence/drizzle/repositories";

import { assertModelEditPermission } from "../assert-model-edit-permission";

export const bindScenarioExchange = withAuth(
  async (input: {
    modelId: string;
    scenarioId: string;
    messageId: string;
    relationshipId: string | null;
  }) => {
    await assertModelEditPermission(input.modelId);
    const [scenario, message] = await Promise.all([
      scenarioRepository.findById({ id: input.scenarioId }),
      messageRepository.findById({ id: input.messageId }),
    ]);
    if (
      !scenario ||
      scenario.modelId !== input.modelId ||
      message?.scenarioId !== scenario.id
    ) {
      throw new Error("The scenario and message must belong to this model");
    }
    if (input.relationshipId !== null) {
      const [lifelines, elements, relationships] = await Promise.all([
        lifelineRepository.findByScenarioId({ scenarioId: scenario.id }),
        elementRepository.findElementsByModelId({ modelId: scenario.modelId }),
        relationshipRepository.findRelationshipsByModelId({
          modelId: scenario.modelId,
        }),
      ]);
      const source = scenarioParticipant(
        lifelines.find((lifeline) => lifeline.id === message.sourceLifelineId),
      );
      const target = scenarioParticipant(
        lifelines.find((lifeline) => lifeline.id === message.targetLifelineId),
      );
      if (
        !source ||
        !target ||
        !scenarioExchangeCandidates(
          source,
          target,
          elements.map((element) => element.toJSON()),
          relationships.map((relationship) => relationship.toJSON()),
        ).some((candidate) => candidate.id === input.relationshipId)
      ) {
        throw new Error(
          "Choose an exchange between the message participants in this model",
        );
      }
    }
    const updated = await messageRepository.update({
      id: message.id,
      exchangeRelationshipId: input.relationshipId,
    });
    return updated.toJSON();
  },
);
