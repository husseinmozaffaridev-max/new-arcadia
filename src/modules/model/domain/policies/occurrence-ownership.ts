type Occurrence = {
  id: string;
  parentId: string | null;
  properties: unknown;
};

function identity(row: Occurrence) {
  const p = row.properties as Record<string, unknown> | null;
  return {
    semantic: p?.capellaSemanticId,
    type: p?.capellaType,
    view: p?.capellaRepresentationId,
  };
}

function sameObject(a: Occurrence, b: Occurrence) {
  const left = identity(a);
  const right = identity(b);
  return (
    a.id === b.id ||
    (typeof left.semantic === "string" &&
      !!left.semantic &&
      typeof left.type === "string" &&
      left.semantic === right.semantic &&
      left.type === right.type)
  );
}

/** Resolve each occurrence to its own view's owner, retaining semantic ownership
 * when that owner has no graphical occurrence in the view. */
export function planOccurrenceReparent(
  rows: Occurrence[],
  childId: string,
  ownerId: string | null,
) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const child = byId.get(childId);
  const owner = ownerId ? byId.get(ownerId) : undefined;
  if (!child || (ownerId && !owner))
    throw new Error("Ownership requires elements from the same model");
  const owners = owner ? rows.filter((row) => sameObject(row, owner)) : [];
  const updates = new Map<string, string | null>();
  for (const peer of rows.filter((row) => sameObject(row, child))) {
    const local = owners.filter(
      (row) => identity(row).view === identity(peer).view,
    );
    const existing = local.find((row) => row.id === peer.parentId);
    const chosen =
      peer.id === child.id
        ? owner
        : (existing ?? (local.length === 1 ? local[0] : owner));
    updates.set(peer.id, chosen?.id ?? null);
  }
  for (const parentId of new Set(updates.values())) {
    let id = parentId;
    const visited = new Set<string>();
    while (id) {
      if (visited.has(id) || updates.has(id))
        throw new Error("Ownership would create a containment cycle");
      visited.add(id);
      id = byId.get(id)?.parentId ?? null;
    }
  }
  return updates;
}
