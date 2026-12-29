import type { Element } from "../types/element";

/** Project diagram occurrences onto the activity hierarchy in the model tree. */
export function explorerActivities(elements: Element[]): Element[] {
  const entries = new Map<string, Element>();
  const keyById = new Map<string, string>();
  const byId = new Map(elements.map((element) => [element.id, element]));

  for (const element of elements) {
    const properties = element.properties;
    if (
      element.type !== "OperationalActivity" ||
      properties?.capellaType !== "OperationalActivity" ||
      typeof properties.capellaSemanticId !== "string" ||
      !properties.capellaSemanticId
    ) {
      continue;
    }

    const key = JSON.stringify([element.modelId, properties.capellaSemanticId]);
    keyById.set(element.id, key);
    const current = entries.get(key);
    // Prefer the model entry over a graphical placement with its own caption
    // and parent. That entry also owns the existing breakdown hierarchy.
    if (
      !current ||
      (current.properties?.capellaGraphicalId && !properties.capellaGraphicalId)
    ) {
      entries.set(key, element);
    }
  }

  return elements.flatMap((element) => {
    const key = keyById.get(element.id);
    if (key && entries.get(key)?.id !== element.id) return [];
    if (!element.parentId) return [element];

    const parentKey = keyById.get(element.parentId);
    const parent = parentKey
      ? entries.get(parentKey)
      : byId.get(element.parentId);
    const graphicalAllocation =
      element.type === "OperationalActivity" &&
      element.properties?.capellaGraphicalId &&
      parent?.type !== "OperationalActivity";
    const parentId =
      graphicalAllocation || parent?.id === element.id
        ? null
        : (parent?.id ?? element.parentId);
    return [{ ...element, parentId }];
  });
}
