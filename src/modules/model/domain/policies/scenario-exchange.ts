import { ElementType } from "../value-objects/element-type";

const scenarioExchangeTypes = new Set([
  "FunctionalExchange",
  "ComponentExchange",
  "OperationalExchange",
  "CommunicationMean",
  "SystemExchange",
  "LogicalExchange",
  "PhysicalExchange",
]);

export function scenarioExchangeCandidates<
  T extends {
    type: string;
    sourceElementId: string;
    targetElementId: string;
  },
>(
  source: string,
  target: string,
  elements: ReadonlyArray<{
    id: string;
    type: string;
    parentId?: string | null;
  }>,
  relationships: readonly T[],
): T[] {
  const elementsById = new Map(
    elements.map((element) => [element.id, element]),
  );
  const ownersByFunction = new Map<string, Set<string>>();
  for (const relationship of relationships) {
    if (relationship.type !== "Allocation") continue;
    const owners =
      ownersByFunction.get(relationship.sourceElementId) ?? new Set<string>();
    owners.add(relationship.targetElementId);
    ownersByFunction.set(relationship.sourceElementId, owners);
  }
  const participantMatches = (endpointId: string, participantId: string) => {
    if (endpointId === participantId) return true;
    const endpoint = elementsById.get(endpointId);
    const ownerId =
      endpoint && ElementType.tryFrom(endpoint.type)?.isPort()
        ? endpoint.parentId
        : endpointId;
    return (
      ownerId !== null &&
      ownerId !== undefined &&
      (ownerId === participantId ||
        ownersByFunction.get(ownerId)?.has(participantId))
    );
  };
  return relationships.filter(
    (relationship) =>
      scenarioExchangeTypes.has(relationship.type) &&
      participantMatches(relationship.sourceElementId, source) &&
      participantMatches(relationship.targetElementId, target),
  );
}

export function scenarioParticipant(
  lifeline:
    | {
        representedElementId?: string | null;
        representedElementExternalId?: string | null;
      }
    | undefined,
): string | null {
  return (
    lifeline?.representedElementExternalId ??
    lifeline?.representedElementId ??
    null
  );
}
