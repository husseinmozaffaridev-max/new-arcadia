import type { Edge, Node, XYPosition } from "@xyflow/react";
import { create } from "zustand";
import { sortNodesParentsFirst } from "../helpers/arch-canvas";
import type { ClassElementTypeValue } from "../types/class-diagram";
import type { ElementTypeValue } from "../types/element";
import type { LayerValue } from "../types/layer";
import type { RelationshipTypeValue } from "../types/relationship";

// Re-export types from typed stores for backward compatibility.
// New code should import from arch-canvas.ts or class-canvas.ts directly.
export type {
  ElementNodeData,
  RelationshipEdgeData,
} from "./arch-canvas";
export type {
  ClassEdgeData,
  ClassNodeData,
} from "./class-canvas";

import type { ElementNodeData, RelationshipEdgeData } from "./arch-canvas";
import type { ClassEdgeData, ClassNodeData } from "./class-canvas";

/** @deprecated Import from arch-canvas.ts or class-canvas.ts instead. */
export type CanvasNode = Node<ElementNodeData | ClassNodeData>;
/** @deprecated Import from arch-canvas.ts or class-canvas.ts instead. */
export type CanvasEdge = Edge<RelationshipEdgeData | ClassEdgeData>;

export interface PendingConnection {
  sourceNodeId: string;
  targetNodeId: string;
  allowedTypes: RelationshipTypeValue[];
}

export interface ElementInsertRequest {
  elementId: string;
  elementType: ElementTypeValue;
  name: string;
  description?: string;
  status: "DRAFT" | "VALIDATED" | "DEPRECATED";
  token: number;
}

export type CanvasHistoryEffect =
  | { kind: "layout" }
  | {
      kind: "create-arch-element";
      elementId: string;
      modelId: string;
      elementType: ElementTypeValue;
      layer: LayerValue;
      name: string;
      description?: string;
      parentId?: string | null;
    }
  | {
      kind: "create-class-element";
      elementId: string;
      modelId: string;
      elementType: ClassElementTypeValue;
      layer: LayerValue;
      name: string;
    }
  | {
      kind: "create-arch-relationship";
      relationshipId: string;
      modelId: string;
    }
  | {
      kind: "reparent-arch-element";
      elementId: string;
      name: string;
      description?: string;
      prevParentId: string | null;
      nextParentId: string | null;
    };

interface CanvasSnapshot {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  effect?: CanvasHistoryEffect;
}

const MAX_HISTORY = 50;

export interface CanvasState {
  diagramId: string | null;
  modelId: string | null;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  pendingConnection: PendingConnection | null;
  insertRequest: ElementInsertRequest | null;

  past: CanvasSnapshot[];
  future: CanvasSnapshot[];
  canUndo: boolean;
  canRedo: boolean;

  initCanvas: (
    diagramId: string,
    modelId: string,
    nodes: CanvasNode[],
    edges: CanvasEdge[],
  ) => void;
  setNodes: (nodes: CanvasNode[]) => void;
  setEdges: (edges: CanvasEdge[]) => void;
  pushHistory: (
    effect?: CanvasHistoryEffect,
    snapshotOverride?: { nodes: CanvasNode[]; edges: CanvasEdge[] },
  ) => void;
  annotateLastHistory: (effect: CanvasHistoryEffect) => void;
  undo: () => void;
  redo: () => void;
  undoStep: () => { undone: true; effect?: CanvasHistoryEffect } | null;
  redoStep: () => { redone: true; effect?: CanvasHistoryEffect } | null;
  remapElementId: (oldId: string, newId: string) => void;
  addNode: (node: CanvasNode) => void;
  updateNodePosition: (id: string, position: XYPosition) => void;
  updateNode: (id: string, partial: Partial<CanvasNode>) => void;
  updateNodeData: (
    id: string,
    data: Partial<ElementNodeData | ClassNodeData>,
  ) => void;
  updateEdgeData: (
    id: string,
    data: Partial<RelationshipEdgeData | ClassEdgeData>,
  ) => void;
  removeNode: (id: string) => void;
  addEdge: (edge: CanvasEdge) => void;
  removeEdge: (id: string) => void;
  selectNode: (id: string | null) => void;
  selectEdge: (id: string | null) => void;
  setPendingConnection: (conn: PendingConnection | null) => void;
  requestElementInsert: (req: Omit<ElementInsertRequest, "token">) => void;
  clearInsertRequest: () => void;
  reset: () => void;
}

function remapSnapshotId(
  snapshot: CanvasSnapshot,
  oldId: string,
  newId: string,
): CanvasSnapshot {
  const remapEffect = (
    eff?: CanvasHistoryEffect,
  ): CanvasHistoryEffect | undefined => {
    if (!eff) return eff;
    if ("elementId" in eff && eff.elementId === oldId) {
      return { ...eff, elementId: newId };
    }
    return eff;
  };

  return {
    nodes: snapshot.nodes.map((n) => {
      const nextId = n.id === oldId ? newId : n.id;
      const nextParentId = n.parentId === oldId ? newId : n.parentId;
      const nextData =
        n.data && "elementId" in n.data && n.data.elementId === oldId
          ? {
              ...n.data,
              elementId: newId,
              parentId: n.data.parentId === oldId ? newId : n.data.parentId,
            }
          : n.data && "parentId" in n.data && n.data.parentId === oldId
            ? { ...n.data, parentId: newId }
            : n.data;
      return {
        ...n,
        id: nextId,
        parentId: nextParentId,
        data: nextData,
      } as CanvasNode;
    }),
    edges: snapshot.edges.map((e) => ({
      ...e,
      source: e.source === oldId ? newId : e.source,
      target: e.target === oldId ? newId : e.target,
    })) as CanvasEdge[],
    effect: remapEffect(snapshot.effect),
  };
}

export const useCanvasStore = create<CanvasState>((set) => ({
  diagramId: null,
  modelId: null,
  nodes: [],
  edges: [],
  selectedNodeId: null,
  selectedEdgeId: null,
  pendingConnection: null,
  insertRequest: null,
  past: [],
  future: [],
  canUndo: false,
  canRedo: false,

  initCanvas: (diagramId, modelId, nodes, edges) =>
    set({
      diagramId,
      modelId,
      nodes: sortNodesParentsFirst(nodes),
      edges,
      selectedNodeId: null,
      selectedEdgeId: null,
      insertRequest: null,
      past: [],
      future: [],
      canUndo: false,
      canRedo: false,
    }),

  setNodes: (nodes) => set({ nodes: sortNodesParentsFirst(nodes) }),
  setEdges: (edges) => set({ edges }),

  pushHistory: (effect, snapshotOverride) =>
    set((s) => {
      const snapshot: CanvasSnapshot = {
        nodes: snapshotOverride?.nodes ?? s.nodes,
        edges: snapshotOverride?.edges ?? s.edges,
        effect,
      };
      const newPast = [...s.past, snapshot].slice(-MAX_HISTORY);
      return { past: newPast, future: [], canUndo: true, canRedo: false };
    }),

  annotateLastHistory: (effect) =>
    set((s) => {
      if (s.past.length === 0) return {};
      const newPast = [...s.past];
      const last = newPast[newPast.length - 1];
      newPast[newPast.length - 1] = { ...last, effect };
      return { past: newPast };
    }),

  undo: () => {
    useCanvasStore.getState().undoStep();
  },

  redo: () => {
    useCanvasStore.getState().redoStep();
  },

  undoStep: () => {
    let result: { undone: true; effect?: CanvasHistoryEffect } | null = null;
    set((s) => {
      if (s.past.length === 0) return {};
      const newPast = [...s.past];
      const prev = newPast.pop();
      if (!prev) return {};
      result = { undone: true, effect: prev.effect };
      const newFuture = [
        ...s.future,
        { nodes: s.nodes, edges: s.edges, effect: prev.effect },
      ];
      return {
        nodes: sortNodesParentsFirst(prev.nodes),
        edges: prev.edges,
        past: newPast,
        future: newFuture,
        canUndo: newPast.length > 0,
        canRedo: true,
        selectedNodeId: null,
        selectedEdgeId: null,
      };
    });
    return result;
  },

  redoStep: () => {
    let result: { redone: true; effect?: CanvasHistoryEffect } | null = null;
    set((s) => {
      if (s.future.length === 0) return {};
      const newFuture = [...s.future];
      const next = newFuture.pop();
      if (!next) return {};
      result = { redone: true, effect: next.effect };
      const newPast = [
        ...s.past,
        { nodes: s.nodes, edges: s.edges, effect: next.effect },
      ];
      return {
        nodes: sortNodesParentsFirst(next.nodes),
        edges: next.edges,
        past: newPast,
        future: newFuture,
        canUndo: true,
        canRedo: newFuture.length > 0,
        selectedNodeId: null,
        selectedEdgeId: null,
      };
    });
    return result;
  },

  remapElementId: (oldId, newId) =>
    set((s) => {
      const remappedCurrent = remapSnapshotId(
        { nodes: s.nodes, edges: s.edges },
        oldId,
        newId,
      );
      return {
        nodes: sortNodesParentsFirst(remappedCurrent.nodes),
        edges: remappedCurrent.edges,
        past: s.past.map((snap) => remapSnapshotId(snap, oldId, newId)),
        future: s.future.map((snap) => remapSnapshotId(snap, oldId, newId)),
        selectedNodeId: s.selectedNodeId === oldId ? newId : s.selectedNodeId,
      };
    }),

  addNode: (node) =>
    set((s) => ({ nodes: sortNodesParentsFirst([...s.nodes, node]) })),

  updateNodePosition: (id, position) =>
    set((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === id ? { ...n, position } : n,
      ) as CanvasNode[],
    })),

  updateNode: (id, partial) =>
    set((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === id ? { ...n, ...partial } : n,
      ) as CanvasNode[],
    })),

  updateNodeData: (id, data) =>
    set((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === id ? { ...n, data: { ...n.data, ...data } } : n,
      ) as CanvasNode[],
    })),

  updateEdgeData: (id, data) =>
    set((s) => ({
      edges: s.edges.map((e) =>
        e.id === id ? { ...e, data: { ...e.data, ...data } } : e,
      ) as CanvasEdge[],
    })),

  removeNode: (id) =>
    set((s) => ({
      nodes: s.nodes.filter((n) => n.id !== id),
      edges: s.edges.filter((e) => e.source !== id && e.target !== id),
      selectedNodeId: s.selectedNodeId === id ? null : s.selectedNodeId,
    })),

  addEdge: (edge) => set((s) => ({ edges: [...s.edges, edge] })),

  removeEdge: (id) =>
    set((s) => ({
      edges: s.edges.filter((e) => e.id !== id),
      selectedEdgeId: s.selectedEdgeId === id ? null : s.selectedEdgeId,
    })),

  selectNode: (id) => set({ selectedNodeId: id, selectedEdgeId: null }),
  selectEdge: (id) => set({ selectedEdgeId: id, selectedNodeId: null }),
  setPendingConnection: (conn) => set({ pendingConnection: conn }),

  requestElementInsert: (req) =>
    set({ insertRequest: { ...req, token: Date.now() } }),
  clearInsertRequest: () => set({ insertRequest: null }),

  reset: () =>
    set({
      diagramId: null,
      modelId: null,
      nodes: [],
      edges: [],
      selectedNodeId: null,
      selectedEdgeId: null,
      pendingConnection: null,
      insertRequest: null,
      past: [],
      future: [],
      canUndo: false,
      canRedo: false,
    }),
}));
