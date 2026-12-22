import { ElementType } from "../value-objects/element-type";

export function isArchitectureModeOrState(type: string): boolean {
  return ["Operational", "System", "Logical", "Physical"].some(
    (prefix) => type === `${prefix}Mode` || type === `${prefix}State`,
  );
}

export function contextFromModeState(
  modeId: string,
  elements: readonly {
    id: string;
    type: string;
    parentId?: string | null;
    properties?: { availableInModes?: string[] };
  }[],
  relationships: readonly {
    id: string;
    type: string;
    sourceElementId: string;
    targetElementId: string;
  }[],
) {
  const mode = elements.find((element) => element.id === modeId);
  if (!mode || !isArchitectureModeOrState(mode.type))
    return { elementIds: [], relationshipIds: [] };
  const layer = ElementType.from(mode.type).layer;
  const active = new Set(
    elements
      .filter((element) => {
        const type = ElementType.tryFrom(element.type);
        return (
          type?.isFunction() &&
          type.layer.equals(layer) &&
          element.properties?.availableInModes?.includes(modeId)
        );
      })
      .map((element) => element.id),
  );
  const portIds = elements
    .filter(
      (element) =>
        element.parentId &&
        active.has(element.parentId) &&
        ElementType.tryFrom(element.type)?.isPort(),
    )
    .map((element) => element.id);
  const included = new Set([...active, ...portIds]);
  const interactions = relationships.filter(
    (edge) =>
      [
        "FunctionalExchange",
        "OperationalExchange",
        "LogicalExchange",
        "PhysicalExchange",
      ].includes(edge.type) &&
      included.has(edge.sourceElementId) &&
      included.has(edge.targetElementId),
  );
  return {
    elementIds: [...included],
    relationshipIds: interactions.map((edge) => edge.id),
  };
}
