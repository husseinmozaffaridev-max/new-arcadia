import type { Edge, Node, XYPosition } from "@xyflow/react";
import {
  canNestOnDiagram,
  getDiagramVisibleRelationshipTypes,
  isArchitectureBlank,
  isTreeBreakdownDiagram,
} from "../helpers/diagram";
import { getElementTypeInfo, getNodeTypeForElement } from "../helpers/element";
import type {
  ElementNodeData,
  RelationshipEdgeData,
} from "../stores/arch-canvas";
import type { ElementLayout } from "../types/diagram";
import type { Element } from "../types/element";
import type { RelationshipTypeValue } from "../types/relationship";

export type ArchCanvasNode = Node<ElementNodeData>;

const DEFAULT_NODE_SIZE = { width: 160, height: 60 };

/**
 * Build React Flow nodes from architecture elements + layout data.
 */
export function buildArchNodes(
  elements: Element[],
  elementLayouts: ElementLayout[],
  modelId: string,
  diagramType?: string,
  relationships: ReadonlyArray<{
    type: string;
    sourceElementId: string;
    targetElementId: string;
  }> = [],
): ArchCanvasNode[] {
  const layoutMap = new Map(elementLayouts.map((l) => [l.elementId, l]));

  const displayParents = new Map<string, string>();
  if (isArchitectureBlank(diagramType)) {
    for (const relationship of relationships) {
      const { sourceElementId, targetElementId, type } = relationship;
      if (
        (type !== "Allocation" && type !== "DeploymentLink") ||
        !layoutMap.has(sourceElementId) ||
        !layoutMap.has(targetElementId)
      )
        continue;
      let ancestor: string | undefined = targetElementId;
      while (ancestor !== undefined && ancestor !== sourceElementId) {
        ancestor = displayParents.get(ancestor);
      }
      if (
        ancestor !== sourceElementId &&
        !displayParents.has(sourceElementId)
      ) {
        displayParents.set(sourceElementId, targetElementId);
      }
    }
  }

  const nodes = elements
    .filter((el) => layoutMap.has(el.id))
    .map((el): ArchCanvasNode | null => {
      const layout = layoutMap.get(el.id);
      if (!layout) return null;

      const parentElement = el.parentId
        ? elements.find((p) => p.id === el.parentId)
        : undefined;
      const port = getElementTypeInfo(el.type).category === "port";
      const displayedParent = displayParents.get(el.id);

      const canNest =
        diagramType && parentElement
          ? canNestOnDiagram(el.type, parentElement.type, diagramType)
          : true;

      // In entity, function, and activity breakdown diagrams,
      // decomposition is rendered as a hierarchical tree with branching links (matching Capella),
      // rather than visual box-in-box nesting.
      const isTreeBreakdown = diagramType
        ? isTreeBreakdownDiagram(diagramType)
        : false;

      const effectiveParentId =
        displayedParent ??
        (canNest &&
        !isTreeBreakdown &&
        el.parentId &&
        layoutMap.has(el.parentId)
          ? el.parentId
          : undefined);

      return {
        id: el.id,
        width: port ? 14 : layout.size.width,
        type: getNodeTypeForElement(el.type),
        position: effectiveParentId ? { x: 0, y: 0 } : layout.position,
        parentId: effectiveParentId,
        extent: effectiveParentId && !port ? ("parent" as const) : undefined,
        draggable: port ? false : undefined,
        height: port ? 14 : layout.size.height,
        zIndex: port ? 4 : effectiveParentId ? 1 : 0,
        data: {
          name: el.name,
          elementId: el.id,
          status: el.status,
          modelId,
          elementType: el.type,
          description: el.description,
          parentId: el.parentId,
        },
      };
    })
    .filter((n): n is ArchCanvasNode => n !== null);

  // Calculate relative positions for nested children
  const nodesById = new Map(nodes.map((n) => [n.id, n]));
  const portRows = new Map<string, number>();
  const childBottoms = new Map<string, number>();
  for (const node of sortNodesParentsFirst(nodes).reverse()) {
    if (node.parentId) {
      const parent = nodesById.get(node.parentId);
      if (parent) {
        const parentAbs =
          layoutMap.get(parent.data.elementId)?.position ?? parent.position;
        const childAbs =
          layoutMap.get(node.data.elementId)?.position ?? node.position;
        const x = childAbs.x - parentAbs.x;
        const y = childAbs.y - parentAbs.y;
        if (node.type === "port-node") {
          const type = node.data.elementType;
          const side = type.endsWith("InputPort")
            ? "left"
            : type.endsWith("OutputPort") || type.endsWith("LinkPort")
              ? "right"
              : "left";
          const rowKey = parent.id + side;
          const row = portRows.get(rowKey) ?? 0;
          portRows.set(rowKey, row + 1);
          node.position = {
            x: side === "left" ? -7 : (parent.width ?? 160) - 7,
            y: 25 + row * 19,
          };
          parent.height = Math.max(parent.height ?? 60, node.position.y + 21);
        } else if (displayParents.has(node.id)) {
          node.position = {
            x: Math.max(
              12,
              Math.min(x, (parent.width ?? 160) - (node.width ?? 160) - 12),
            ),
            y:
              y >= 32 && y < (layoutMap.get(parent.id)?.size.height ?? 60)
                ? y
                : (childBottoms.get(parent.id) ?? 24) + 10,
          };
          childBottoms.set(
            parent.id,
            Math.max(
              childBottoms.get(parent.id) ?? 0,
              node.position.y + (node.height ?? 60),
            ),
          );
          parent.width = Math.max(
            parent.width ?? 160,
            node.position.x + (node.width ?? 160) + 12,
          );
          parent.height = Math.max(
            parent.height ?? 60,
            node.position.y + (node.height ?? 60) + 12,
          );
        } else {
          node.position = { x: Math.max(0, x), y: Math.max(0, y) };
        }
      }
    }
  }

  for (const node of nodes) {
    if (
      node.type !== "port-node" ||
      !node.parentId ||
      (!node.data.elementType.endsWith("OutputPort") &&
        !node.data.elementType.endsWith("LinkPort"))
    )
      continue;
    const owner = nodesById.get(node.parentId);
    if (owner) node.position.x = (owner.width ?? 160) - 7;
  }
  // React Flow requires parent nodes to appear before their children in the array.
  return sortNodesParentsFirst(nodes);
}

/**
 * Add modelled allocations, deployments and owned ports of elements already
 * shown in the view. Structural parentage stays in the semantic model.
 */
export function includeArchitectureDetails(
  layouts: ReadonlyArray<ElementLayout>,
  elements: ReadonlyArray<{
    id: string;
    type: string;
    parentId?: string | null;
  }>,
  relationships: ReadonlyArray<{
    type: string;
    sourceElementId: string;
    targetElementId: string;
  }>,
): ElementLayout[] {
  const layoutsById = new Map(
    layouts.map((layout) => [layout.elementId, layout]),
  );
  const elementsById = new Map(
    elements.map((element) => [element.id, element]),
  );
  const childrenByOwner = new Map<string, string[]>();

  for (const element of elements) {
    if (
      !element.parentId ||
      getElementTypeInfo(element.type).category !== "port"
    )
      continue;
    const children = childrenByOwner.get(element.parentId) ?? [];
    children.push(element.id);
    childrenByOwner.set(element.parentId, children);
  }

  for (const relationship of relationships) {
    const { type, sourceElementId, targetElementId } = relationship;
    if (type !== "Allocation" && type !== "DeploymentLink") continue;
    if (!elementsById.has(sourceElementId)) continue;
    const children = childrenByOwner.get(targetElementId) ?? [];
    children.push(sourceElementId);
    childrenByOwner.set(targetElementId, children);
  }

  const queue = [...layouts];
  for (const owner of queue) {
    let y = 44;
    for (const id of childrenByOwner.get(owner.elementId) ?? []) {
      if (layoutsById.has(id)) continue;
      const element = elementsById.get(id);
      if (!element) continue;
      const category = getElementTypeInfo(element.type).category;
      const port = category === "port";
      const size = port
        ? { width: 14, height: 14 }
        : category === "component" || category === "node"
          ? { width: 220, height: 136 }
          : { width: 165, height: 58 };
      const layout = {
        elementId: id,
        position: { x: owner.position.x + 14, y: owner.position.y + y },
        size,
      };
      if (!port) y += size.height + 16;
      layoutsById.set(id, layout);
      queue.push(layout);
    }
  }

  return queue;
}

/**
 * Ensures every parent node precedes its descendants so React Flow resolves
 * `parentId` and `extent: "parent"` reliably regardless of element creation order.
 */
export function sortNodesParentsFirst<
  T extends { id: string; parentId?: string },
>(nodes: T[]): T[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const depthMemo = new Map<string, number>();

  const getDepth = (id: string, seen = new Set<string>()): number => {
    const cached = depthMemo.get(id);
    if (cached !== undefined) return cached;
    if (seen.has(id)) return 0;
    const node = byId.get(id);
    if (!node?.parentId || !byId.has(node.parentId)) {
      depthMemo.set(id, 0);
      return 0;
    }
    seen.add(id);
    const depth = getDepth(node.parentId, seen) + 1;
    depthMemo.set(id, depth);
    return depth;
  };

  return [...nodes].sort((a, b) => getDepth(a.id) - getDepth(b.id));
}

/**
 * Build React Flow edges from architecture relationships.
 * Only includes edges where both source and target exist on the canvas.
 */
export type ArchCanvasEdge = Edge<RelationshipEdgeData>;

// Saved diagrams may still contain relationships created with older layer-specific names.
const LEGACY_EXCHANGES: Record<string, string[]> = {
  OAB: ["OperationalExchange"],
  OAIB: ["OperationalExchange"],
  OPD: ["OperationalExchange"],
  OAS: ["OperationalExchange"],
  CSA: ["SystemExchange"],
  SAB: ["SystemExchange"],
  LAB: ["LogicalExchange"],
  LDFB: ["LogicalExchange"],
  LAS: ["LogicalExchange"],
  LS: ["LogicalExchange"],
  PAB: ["PhysicalExchange"],
  PDFB: ["PhysicalExchange"],
  PAS: ["PhysicalExchange"],
  PS: ["PhysicalExchange"],
};

export function buildArchEdges(
  relationships: Array<{
    id: string;
    name: string;
    type: string;
    description?: string;
    sourceElementId: string;
    targetElementId: string;
  }>,
  nodeIds: Set<string>,
  modelId: string,
  diagramType?: string,
  elements?: Array<{ id: string; parentId?: string | null; type?: string }>,
  visibleRelationshipIds?: ReadonlyArray<string> | null,
): ArchCanvasEdge[] {
  const allowedRelTypes = diagramType
    ? new Set([
        ...getDiagramVisibleRelationshipTypes(diagramType),
        ...(LEGACY_EXCHANGES[diagramType] ?? []),
      ])
    : null;

  const elementsById = new Map(
    elements?.map((element) => [element.id, element]),
  );
  const endpointOnCanvas = (id: string) => {
    if (nodeIds.has(id)) return id;
    const element = elementsById.get(id);
    return element?.type && getElementTypeInfo(element.type).category === "port"
      ? (element.parentId ?? id)
      : id;
  };
  const edges: ArchCanvasEdge[] = relationships
    .map((rel) => ({
      ...rel,
      sourceElementId: endpointOnCanvas(rel.sourceElementId),
      targetElementId: endpointOnCanvas(rel.targetElementId),
    }))
    .filter(
      (rel) =>
        (visibleRelationshipIds == null ||
          visibleRelationshipIds.includes(rel.id)) &&
        nodeIds.has(rel.sourceElementId) &&
        nodeIds.has(rel.targetElementId) &&
        (!allowedRelTypes ||
          allowedRelTypes.has(rel.type as RelationshipTypeValue)),
    )
    .map((rel) => ({
      id: rel.id,
      type: "architecture-edge" as const,
      source: rel.sourceElementId,
      target: rel.targetElementId,
      data: {
        name: rel.name,
        modelId,
        relationshipId: rel.id,
        relationshipType: rel.type as RelationshipTypeValue,
        description: rel.description ?? "",
      },
    }));

  // On entity, function, and activity breakdown diagrams,
  // automatically create tree hierarchy links between parent and child elements
  const isTreeBreakdown = diagramType
    ? isTreeBreakdownDiagram(diagramType)
    : false;

  if (isTreeBreakdown && elements) {
    const elMap = new Map(elements.map((e) => [e.id, e]));
    for (const nodeId of nodeIds) {
      const el = elMap.get(nodeId);
      if (el?.parentId && nodeIds.has(el.parentId)) {
        edges.push({
          id: `tree-${el.parentId}-${el.id}`,
          type: "architecture-edge" as const,
          source:
            diagramType === "OEBD" || diagramType === "OEB"
              ? el.id
              : el.parentId,
          target:
            diagramType === "OEBD" || diagramType === "OEB"
              ? el.parentId
              : el.id,
          selectable: false,
          deletable: false,
          data: {
            name: "",
            modelId,
            relationshipId: `tree-${el.parentId}-${el.id}`,
            relationshipType: "Generalization" as RelationshipTypeValue,
            description: "Contained In",
            hierarchy: true,
            hierarchyArrow: diagramType === "OEBD" || diagramType === "OEB",
          },
        });
      }
    }
  }

  return edges;
}

function parseNodeDim(val: unknown): number | undefined {
  if (typeof val === "number" && Number.isFinite(val) && val > 0) return val;
  if (typeof val === "string") {
    const parsed = parseFloat(val);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return undefined;
}

/**
 * Convert React Flow nodes to absolute layout positions for persistence.
 */
export function nodesToArchLayouts(
  nodes: Array<{
    id?: string;
    position: XYPosition;
    data: { elementId: string; parentId?: string | null };
    parentId?: string;
    width?: number;
    height?: number;
    style?: { width?: number | string; height?: number | string };
    measured?: { width?: number; height?: number };
  }>,
): ElementLayout[] {
  const nodesById = new Map(nodes.map((n) => [n.id ?? n.data.elementId, n]));

  return nodes.map((node) => {
    let absX = node.position.x;
    let absY = node.position.y;
    let current = node;
    const visited = new Set<string>();

    while (current.parentId && !visited.has(current.parentId)) {
      visited.add(current.parentId);
      const parent = nodesById.get(current.parentId);
      if (!parent) break;
      absX += parent.position.x;
      absY += parent.position.y;
      current = parent;
    }

    const width =
      parseNodeDim(node.width) ??
      parseNodeDim(node.style?.width) ??
      parseNodeDim(node.measured?.width) ??
      DEFAULT_NODE_SIZE.width;
    const height =
      parseNodeDim(node.height) ??
      parseNodeDim(node.style?.height) ??
      parseNodeDim(node.measured?.height) ??
      DEFAULT_NODE_SIZE.height;

    return {
      position: { x: absX, y: absY },
      elementId: node.data.elementId,
      size: {
        width,
        height,
      },
    };
  });
}

/**
 * Compute a cascade position for a new node based on existing node count.
 */
export function cascadePosition(nodeCount: number): XYPosition {
  return {
    x: 80 + (nodeCount % 6) * 40,
    y: 80 + (nodeCount % 6) * 40,
  };
}
