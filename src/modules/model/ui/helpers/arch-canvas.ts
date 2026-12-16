import type { Edge, Node, XYPosition } from "@xyflow/react";
import {
  canNestOnDiagram,
  getDiagramVisibleRelationshipTypes,
  isTreeBreakdownDiagram,
} from "../helpers/diagram";
import { getNodeTypeForElement } from "../helpers/element";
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
): ArchCanvasNode[] {
  const layoutMap = new Map(elementLayouts.map((l) => [l.elementId, l]));

  const nodes = elements
    .filter((el) => layoutMap.has(el.id))
    .map((el): ArchCanvasNode | null => {
      const layout = layoutMap.get(el.id);
      if (!layout) return null;

      const parentElement = el.parentId
        ? elements.find((p) => p.id === el.parentId)
        : undefined;
      const isParentActor = parentElement?.type?.endsWith("Actor");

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
        canNest &&
        !isTreeBreakdown &&
        !isParentActor &&
        el.parentId &&
        layoutMap.has(el.parentId)
          ? el.parentId
          : undefined;

      return {
        id: el.id,
        width: layout.size.width,
        type: getNodeTypeForElement(el.type),
        position: effectiveParentId ? { x: 0, y: 0 } : layout.position,
        parentId: effectiveParentId,
        extent: effectiveParentId ? ("parent" as const) : undefined,
        height: layout.size.height,
        zIndex: effectiveParentId ? 1 : 0,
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
  for (const node of nodes) {
    if (node.parentId) {
      const parent = nodesById.get(node.parentId);
      if (parent) {
        const parentAbs =
          layoutMap.get(parent.data.elementId)?.position ?? parent.position;
        const childAbs =
          layoutMap.get(node.data.elementId)?.position ?? node.position;
        node.position = {
          x: Math.max(0, childAbs.x - parentAbs.x),
          y: Math.max(0, childAbs.y - parentAbs.y),
        };
      }
    }
  }

  // React Flow requires parent nodes to appear before their children in the array.
  return sortNodesParentsFirst(nodes);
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
  elements?: Array<{ id: string; parentId?: string | null }>,
  visibleRelationshipIds?: ReadonlyArray<string> | null,
): ArchCanvasEdge[] {
  const allowedRelTypes = diagramType
    ? new Set([
        ...getDiagramVisibleRelationshipTypes(diagramType),
        ...(LEGACY_EXCHANGES[diagramType] ?? []),
      ])
    : null;

  const edges: ArchCanvasEdge[] = relationships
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
