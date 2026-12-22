import type { CanvasEdge, CanvasNode } from "../stores/canvas";
import { getElementTypeInfo } from "./element";
import { getDisplayedRelationshipType } from "./relationship";

export const ARCHITECTURE_FILTERS = [
  ["hide-functions", "Hide functions or activities"],
  ["hide-function-exchanges", "Hide functional exchanges or interactions"],
  ["hide-connections", "Hide component exchanges or communication means"],
  ["hide-roles", "Hide operational roles"],
  ["hide-actors", "Hide actors"],
  ["hide-physical-links", "Hide physical links"],
  ["hide-deployments", "Hide deployed components"],
  ["hide-unused-ports", "Hide ports without exchanges"],
  ["hide-allocated-exchanges", "Hide allocated functional exchanges"],
] as const;

export function filterArchitecture(
  nodes: CanvasNode[],
  edges: CanvasEdge[],
  filters: readonly string[],
  allocatedExchangeIds: ReadonlySet<string>,
) {
  if (!filters.length) return { nodes, edges };
  const enabled = new Set(filters);
  const hidden = new Set<string>();
  const relationshipType = (edge: CanvasEdge) => {
    if (!edge.data || !("relationshipType" in edge.data)) return "";
    return getDisplayedRelationshipType(edge.data);
  };
  const hideEdge = (edge: CanvasEdge) => {
    const type = relationshipType(edge);
    return (
      (enabled.has("hide-function-exchanges") &&
        [
          "FunctionalExchange",
          "OperationalExchange",
          "LogicalExchange",
          "PhysicalExchange",
        ].includes(type)) ||
      (enabled.has("hide-connections") &&
        ["ComponentExchange", "SystemExchange", "CommunicationMean"].includes(
          type,
        )) ||
      (enabled.has("hide-physical-links") && type === "PhysicalLink") ||
      (enabled.has("hide-deployments") && type === "DeploymentLink") ||
      (enabled.has("hide-allocated-exchanges") &&
        allocatedExchangeIds.has(edge.id))
    );
  };
  const visibleNodeIds = new Set(
    nodes.filter((node) => !node.hidden).map((node) => node.id),
  );
  const remaining = edges.filter(
    (edge) =>
      !edge.hidden &&
      !hideEdge(edge) &&
      visibleNodeIds.has(edge.source) &&
      visibleNodeIds.has(edge.target),
  );
  const connectedPorts = new Set(
    remaining.flatMap((edge) => [edge.source, edge.target]),
  );
  const deployedIds = new Set(
    edges
      .filter((edge) => relationshipType(edge) === "DeploymentLink")
      .map((edge) => edge.source),
  );
  for (const node of nodes) {
    const type =
      node.data &&
      "elementType" in node.data &&
      typeof node.data.elementType === "string"
        ? node.data.elementType
        : "";
    const category = getElementTypeInfo(type).category;
    if (
      node.hidden ||
      (enabled.has("hide-functions") && category === "function") ||
      (enabled.has("hide-roles") && type === "OperationalRole") ||
      (enabled.has("hide-actors") && category === "actor") ||
      (enabled.has("hide-deployments") && deployedIds.has(node.id)) ||
      (enabled.has("hide-unused-ports") &&
        category === "port" &&
        !connectedPorts.has(node.id))
    ) {
      hidden.add(node.id);
    }
    // Canvas nodes are ordered by parent before child.
    if (node.parentId && hidden.has(node.parentId)) hidden.add(node.id);
  }

  return {
    nodes: nodes.map((node) =>
      hidden.has(node.id) ? { ...node, hidden: true } : node,
    ),
    edges: edges.map((edge) =>
      hideEdge(edge) || hidden.has(edge.source) || hidden.has(edge.target)
        ? { ...edge, hidden: true }
        : edge,
    ),
  };
}
