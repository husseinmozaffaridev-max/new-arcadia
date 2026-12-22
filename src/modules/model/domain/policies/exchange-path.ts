import { ElementType } from "../value-objects/element-type";

export function isExchangePathType(type: string): boolean {
  return type === "OperationalProcess" || type.endsWith("FunctionalChain");
}

export function isPathExchange(type: string, operational: boolean): boolean {
  return (
    type === "FunctionalExchange" ||
    (operational && type === "OperationalExchange") ||
    (!operational &&
      (type === "LogicalExchange" || type === "PhysicalExchange"))
  );
}

export function resolveExchangePath(
  ids: readonly string[],
  elements: ReadonlyArray<{
    id: string;
    type: string;
    parentId?: string | null;
  }>,
  relationships: ReadonlyArray<{
    id: string;
    type: string;
    sourceElementId: string;
    targetElementId: string;
  }>,
  operational: boolean,
): { elementIds: string[]; relationshipIds: string[] } | null {
  const elementsById = new Map(
    elements.map((element) => [element.id, element]),
  );
  const relationshipsById = new Map(
    relationships.map((relationship) => [relationship.id, relationship]),
  );
  const endpoint = (id: string) => {
    const element = elementsById.get(id);
    return element && ElementType.tryFrom(element.type)?.isPort()
      ? elementsById.get(element.parentId ?? "")
      : element;
  };
  const involved = new Set<string>();
  let previousTarget: string | undefined;
  for (const id of ids) {
    const relationship = relationshipsById.get(id);
    if (!relationship || !isPathExchange(relationship.type, operational))
      return null;
    const source = endpoint(relationship.sourceElementId);
    const target = endpoint(relationship.targetElementId);
    if (
      !source ||
      !target ||
      !ElementType.tryFrom(source.type)?.isFunction() ||
      !ElementType.tryFrom(target.type)?.isFunction() ||
      (previousTarget !== undefined && previousTarget !== source.id)
    )
      return null;
    for (const elementId of [
      source.id,
      target.id,
      relationship.sourceElementId,
      relationship.targetElementId,
    ]) {
      involved.add(elementId);
    }
    previousTarget = target.id;
  }
  return { elementIds: [...involved], relationshipIds: [...new Set(ids)] };
}
