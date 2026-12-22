import { MarkerType, Position } from "@xyflow/react";
import dagre from "dagre";
import type { ChainGraph } from "../../domain/policies/chain-graph";
import type { CanvasEdge, CanvasNode } from "../stores/canvas";

export type ChainOverlay = {
  graph: ChainGraph;
  labels: { id: string; name: string }[];
};

export function buildChainOverlay(
  overlay: ChainOverlay,
  offset: { x: number; y: number },
) {
  const size = { width: 172, height: 48 };
  const graph = new dagre.graphlib.Graph({ multigraph: true });
  graph.setGraph({ rankdir: "LR", ranksep: 70, nodesep: 36 });
  graph.setDefaultEdgeLabel(() => ({}));
  const graphIds = new Set(overlay.graph.nodes.map((node) => node.id));
  const links = overlay.graph.sequenceLinks.filter(
    (link) => graphIds.has(link.sourceId) && graphIds.has(link.targetId),
  );
  for (const node of overlay.graph.nodes) graph.setNode(node.id, { ...size });
  for (const [index, link] of links.entries())
    graph.setEdge(link.sourceId, link.targetId, {}, String(index));
  dagre.layout(graph);
  const overlayId = (id: string) => `chain-preview:${id}`;
  const labels = new Map(overlay.labels.map((label) => [label.id, label.name]));
  const nodes: CanvasNode[] = overlay.graph.nodes.map((node) => {
    const position = graph.node(node.id);
    return {
      id: overlayId(node.id),
      position: {
        x: position.x - size.width / 2 + offset.x,
        y: position.y - size.height / 2 + offset.y,
      },
      ...size,
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
      draggable: false,
      connectable: false,
      selectable: false,
      deletable: false,
      focusable: false,
      data: {
        label: labels.get(node.id) ?? node.kind,
        name: labels.get(node.id) ?? node.kind,
        elementId: overlayId(node.id),
        modelId: "",
        elementType: "OperationalProcess",
        status: "DRAFT",
      },
      style: {
        background: "var(--card)",
        color: "var(--card-foreground)",
        borderColor: "var(--primary)",
        borderRadius: node.kind === "control" ? 22 : 6,
      },
    };
  });
  const edges: CanvasEdge[] = links.map((link, index) => ({
    id: overlayId(`sequence-${index}`),
    source: overlayId(link.sourceId),
    target: overlayId(link.targetId),
    label: link.condition,
    type: "smoothstep",
    markerEnd: { type: MarkerType.ArrowClosed },
    style: { strokeDasharray: "4 3" },
    selectable: false,
    deletable: false,
    focusable: false,
  }));
  return { nodes, edges };
}
