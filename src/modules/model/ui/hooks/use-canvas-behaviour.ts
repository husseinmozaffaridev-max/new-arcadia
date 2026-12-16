"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  applyEdgeChanges,
  applyNodeChanges,
  type EdgeMouseHandler,
  type NodeMouseHandler,
  type OnEdgesChange,
  type OnNodeDrag,
  type OnNodesChange,
} from "@xyflow/react";
import { type DragEventHandler, useCallback, useEffect, useRef } from "react";
import {
  type CanvasEdge,
  type CanvasNode,
  useCanvasStore,
} from "../stores/canvas";
import { useCanEditActiveLayer, useWorkbenchStore } from "../stores/workbench";
import type { RelationshipTypeValue } from "../types/relationship";
import { useCanvasHistorySync } from "./use-canvas-history";
import { useRemoveElementSync } from "./use-remove-element";
import { useRemoveRelationshipSync } from "./use-remove-relationship";
import { useSaveManager } from "./use-save-manager";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

export type UseCanvasBehaviourProps = {
  onConfirm: (
    type: RelationshipTypeValue,
    name: string,
    description: string,
  ) => void;
};

/**
 * Shared canvas behaviour for both architecture and class diagrams.
 * Provides store access, ReactFlow event handlers, keyboard shortcuts,
 * auto-select from explorer, and drag-over handling.
 */
export function useCanvasBehaviour({ onConfirm }: UseCanvasBehaviourProps) {
  const reactFlowRef = useRef<HTMLDivElement>(null);
  const { notifyChange } = useSaveManager();
  const canEdit = useCanEditActiveLayer();
  const dragStartPositionsRef = useRef<Map<string, { x: number; y: number }>>(
    new Map(),
  );
  const resizingNodesRef = useRef<Set<string>>(new Set());

  const {
    nodes,
    edges,
    setNodes,
    setEdges,
    selectEdge,
    selectNode,
    pushHistory,
    addNode,
    diagramId,
    modelId,
    reset,
    addEdge,
    initCanvas,
    updateNodePosition,
    setPendingConnection,
    selectedEdgeId,
    selectedNodeId,
    pendingConnection,
    clearInsertRequest,
  } = useCanvasStore();

  const { undo, redo } = useCanvasHistorySync();
  const { removeElement, removeElementFromDiagram, deleteElementFromModel } =
    useRemoveElementSync();
  const { removeRelationship } = useRemoveRelationshipSync();
  const queryClient = useQueryClient();

  // Auto-select element when selectedElementId changes (from explorer navigation)
  const selectedElementId = useWorkbenchStore((s) => s.selectedElementId);
  useEffect(() => {
    if (selectedElementId) {
      const currentNodes = useCanvasStore.getState().nodes;
      const node = currentNodes.find((n) => n.id === selectedElementId);
      if (node) {
        selectNode(selectedElementId);
      }
    }
  }, [selectedElementId, selectNode]);

  const onNodesChange: OnNodesChange = useCallback(
    (changes) => {
      const currentNodes = useCanvasStore.getState().nodes;

      // Capture pre-resize snapshot on the first resize frame for each node
      for (const change of changes) {
        if (change.type === "dimensions") {
          const resizing = (change as { resizing?: boolean }).resizing;
          if (resizing === true && !resizingNodesRef.current.has(change.id)) {
            resizingNodesRef.current.add(change.id);
            pushHistory({ kind: "layout" });
          } else if (resizing === false) {
            resizingNodesRef.current.delete(change.id);
          }
        }
      }

      setNodes(applyNodeChanges(changes, currentNodes) as CanvasNode[]);

      const hasResizeFinish = changes.some(
        (c) =>
          c.type === "dimensions" &&
          (c as { resizing?: boolean }).resizing === false,
      );
      if (hasResizeFinish) {
        notifyChange();
      }
    },
    [setNodes, notifyChange, pushHistory],
  );

  const onEdgesChange: OnEdgesChange = useCallback(
    (changes) => {
      const currentEdges = useCanvasStore.getState().edges;
      setEdges(applyEdgeChanges(changes, currentEdges) as CanvasEdge[]);
    },
    [setEdges],
  );

  const onNodeClick: NodeMouseHandler<CanvasNode> = useCallback(
    (_, node) => {
      selectNode(node.id);
      useWorkbenchStore.getState().selectElement(node.id);
    },
    [selectNode],
  );

  const onEdgeClick: EdgeMouseHandler<CanvasEdge> = useCallback(
    (_, edge) => {
      selectEdge(edge.id);
    },
    [selectEdge],
  );

  const onNodeDragStart: OnNodeDrag<CanvasNode> = useCallback(
    (_, node) => {
      dragStartPositionsRef.current.set(node.id, { ...node.position });
      pushHistory({ kind: "layout" });
    },
    [pushHistory],
  );

  const onNodeDragStop: OnNodeDrag<CanvasNode> = useCallback(
    (_, node) => {
      const startPos = dragStartPositionsRef.current.get(node.id);
      dragStartPositionsRef.current.delete(node.id);
      const moved =
        !startPos ||
        Math.abs(startPos.x - node.position.x) > 0.5 ||
        Math.abs(startPos.y - node.position.y) > 0.5;
      if (moved) {
        updateNodePosition(node.id, node.position);
        notifyChange();
      }
    },
    [updateNodePosition, notifyChange],
  );

  const handleDragOver: DragEventHandler<HTMLDivElement> = useCallback(
    (event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    },
    [],
  );

  const handleConfirm = useCallback(
    (type: RelationshipTypeValue, name: string, description: string) => {
      if (!pendingConnection) return;
      onConfirm(type, name, description);
    },
    [pendingConnection, onConfirm],
  );

  // Keyboard shortcuts: undo / redo / delete
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!canEdit || isEditableTarget(e.target)) return;

      const isZ = e.code === "KeyZ" || e.key.toLowerCase() === "z";
      const isY = e.code === "KeyY" || e.key.toLowerCase() === "y";

      if ((e.ctrlKey || e.metaKey) && isZ && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if (
        ((e.ctrlKey || e.metaKey) && e.shiftKey && isZ) ||
        ((e.ctrlKey || e.metaKey) && isY)
      ) {
        e.preventDefault();
        redo();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedNodeId) {
          if (e.shiftKey || e.ctrlKey || e.metaKey) {
            deleteElementFromModel(selectedNodeId);
          } else {
            removeElementFromDiagram(selectedNodeId);
          }
        } else if (selectedEdgeId) {
          removeRelationship(selectedEdgeId);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    canEdit,
    removeElementFromDiagram,
    deleteElementFromModel,
    removeRelationship,
    undo,
    redo,
    selectedNodeId,
    selectedEdgeId,
  ]);

  return {
    reactFlowRef,
    nodes,
    edges,
    diagramId,
    modelId,
    pendingConnection,
    selectNode,
    pushHistory,
    addNode,
    addEdge,
    initCanvas,
    reset,
    setPendingConnection,
    clearInsertRequest,
    queryClient,
    onNodesChange,
    onEdgesChange,
    onNodeClick,
    onEdgeClick,
    onNodeDragStart,
    onNodeDragStop,
    handleDragOver,
    handleConfirm,
    removeElement,
    removeElementFromDiagram,
    deleteElementFromModel,
    removeRelationship,
  };
}
