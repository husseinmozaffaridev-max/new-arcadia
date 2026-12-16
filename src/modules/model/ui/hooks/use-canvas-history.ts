"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { toast } from "sonner";
import { useCreateClassElement } from "../clients/create-class-element";
import { useCreateElement } from "../clients/create-element";
import { getClassDiagramByIdKey } from "../clients/get-class-diagram-by-id";
import { getDiagramByIdKey } from "../clients/get-diagram-by-id";
import { getElementsByModelIdKey } from "../clients/get-elements-by-model-id";
import { getRelationshipsByModelIdKey } from "../clients/get-relationships-by-model-id";
import { useRemoveClassElement } from "../clients/remove-class-element";
import { useRemoveElement } from "../clients/remove-element";
import { useRemoveRelationship } from "../clients/remove-relationship";
import { useUpdateClassDiagramLayout } from "../clients/update-class-diagram-layout";
import { useUpdateDiagramLayout } from "../clients/update-diagram-layout";
import { useUpdateElement } from "../clients/update-element";
import { nodesToArchLayouts } from "../helpers/arch-canvas";
import { nodesToAbsoluteLayouts } from "../helpers/class-diagram";
import { type CanvasNode, useCanvasStore } from "../stores/canvas";
import { useModelStore } from "../stores/model";
import { useWorkbenchStore } from "../stores/workbench";

function isActiveClassDiagram(diagramId: string | null, nodes: CanvasNode[]) {
  if (diagramId) {
    const tab = useWorkbenchStore
      .getState()
      .tabs.find((t) => t.diagramId === diagramId);
    if (tab) return tab.type === "CDB";
  }
  return (
    nodes.length > 0 &&
    (nodes[0]?.type === "class-node" || nodes[0]?.type === "package-node")
  );
}

/**
 * Synchronizes canvas undo/redo (`Ctrl+Z` / `Ctrl+Y` and toolbar buttons) with
 * persisted diagram layouts and server-side element/relationship mutations
 * (such as deleting newly created palette elements from the model & explorer).
 */
export function useCanvasHistorySync() {
  const queryClient = useQueryClient();
  const removeElement = useRemoveElement();
  const createElement = useCreateElement();
  const removeClassElement = useRemoveClassElement();
  const createClassElement = useCreateClassElement();
  const removeRelationship = useRemoveRelationship();
  const updateElement = useUpdateElement();
  const updateDiagramLayout = useUpdateDiagramLayout();
  const updateClassDiagramLayout = useUpdateClassDiagramLayout();

  const persistCurrentLayouts = useCallback(() => {
    const { diagramId, modelId, nodes } = useCanvasStore.getState();
    if (!diagramId) return;

    const isClass = isActiveClassDiagram(diagramId, nodes);
    if (isClass && modelId) {
      updateClassDiagramLayout.mutate(
        {
          id: diagramId,
          modelId,
          elementLayouts: nodesToAbsoluteLayouts(nodes),
        },
        {
          onSuccess: () => {
            useModelStore.getState().resetPending();
            useModelStore.getState().setSaveStatus("saved");
            queryClient.invalidateQueries({
              queryKey: getClassDiagramByIdKey(diagramId),
            });
            queryClient.invalidateQueries({ queryKey: ["workbench-data"] });
          },
        },
      );
      return;
    }

    updateDiagramLayout.mutate(
      {
        id: diagramId,
        elementLayouts: nodesToArchLayouts(nodes as never),
      },
      {
        onSuccess: () => {
          useModelStore.getState().resetPending();
          useModelStore.getState().setSaveStatus("saved");
          queryClient.invalidateQueries({
            queryKey: getDiagramByIdKey(diagramId),
          });
          queryClient.invalidateQueries({ queryKey: ["workbench-data"] });
        },
      },
    );
  }, [queryClient, updateClassDiagramLayout, updateDiagramLayout]);

  const undo = useCallback(() => {
    const stepped = useCanvasStore.getState().undoStep();
    if (!stepped) return;

    const { effect } = stepped;

    if (effect?.kind === "create-arch-element") {
      removeElement.mutate(effect.elementId, {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ["workbench-data"] });
          queryClient.invalidateQueries({
            queryKey: getElementsByModelIdKey(effect.modelId),
          });
          persistCurrentLayouts();
        },
        onError: ({ message }) => {
          toast.error(message || "Failed to undo element creation");
        },
      });
      return;
    }

    if (effect?.kind === "create-class-element") {
      removeClassElement.mutate(
        { id: effect.elementId, modelId: effect.modelId },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["workbench-data"] });
            queryClient.invalidateQueries({
              queryKey: ["class-elements", effect.modelId],
            });
            persistCurrentLayouts();
          },
          onError: ({ message }) => {
            toast.error(message || "Failed to undo class element creation");
          },
        },
      );
      return;
    }

    if (effect?.kind === "create-arch-relationship") {
      removeRelationship.mutate(
        {
          modelId: effect.modelId,
          relationshipId: effect.relationshipId,
        },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({
              queryKey: getRelationshipsByModelIdKey(effect.modelId),
            });
            persistCurrentLayouts();
          },
          onError: ({ message }) => {
            toast.error(message || "Failed to undo relationship creation");
          },
        },
      );
      return;
    }

    if (effect?.kind === "reparent-arch-element") {
      updateElement.mutate(
        {
          id: effect.elementId,
          name: effect.name,
          description: effect.description ?? "",
          parentId: effect.prevParentId,
        },
        {
          onSuccess: () => {
            persistCurrentLayouts();
          },
          onError: ({ message }) => {
            toast.error(message || "Failed to undo containment change");
          },
        },
      );
      return;
    }

    persistCurrentLayouts();
  }, [
    persistCurrentLayouts,
    queryClient,
    removeClassElement,
    removeElement,
    removeRelationship,
    updateElement,
  ]);

  const redo = useCallback(() => {
    const stepped = useCanvasStore.getState().redoStep();
    if (!stepped) return;

    const { effect } = stepped;

    if (effect?.kind === "create-arch-element") {
      createElement.mutate(
        {
          type: effect.elementType,
          layer: effect.layer,
          modelId: effect.modelId,
          name: effect.name,
          description: effect.description,
          parentId: effect.parentId ?? undefined,
        },
        {
          onSuccess: ({ data: recreated }) => {
            useCanvasStore
              .getState()
              .remapElementId(effect.elementId, recreated.id);
            queryClient.invalidateQueries({ queryKey: ["workbench-data"] });
            queryClient.invalidateQueries({
              queryKey: getElementsByModelIdKey(effect.modelId),
            });
            persistCurrentLayouts();
          },
          onError: ({ message }) => {
            toast.error(message || "Failed to redo element creation");
          },
        },
      );
      return;
    }

    if (effect?.kind === "create-class-element") {
      createClassElement.mutate(
        {
          modelId: effect.modelId,
          layer: effect.layer,
          name: effect.name,
          elementType: effect.elementType,
        },
        {
          onSuccess: ({ data: recreated }) => {
            useCanvasStore
              .getState()
              .remapElementId(effect.elementId, recreated.id);
            queryClient.invalidateQueries({ queryKey: ["workbench-data"] });
            queryClient.invalidateQueries({
              queryKey: ["class-elements", effect.modelId],
            });
            persistCurrentLayouts();
          },
          onError: ({ message }) => {
            toast.error(message || "Failed to redo class element creation");
          },
        },
      );
      return;
    }

    if (effect?.kind === "reparent-arch-element") {
      updateElement.mutate(
        {
          id: effect.elementId,
          name: effect.name,
          description: effect.description ?? "",
          parentId: effect.nextParentId,
        },
        {
          onSuccess: () => {
            persistCurrentLayouts();
          },
          onError: ({ message }) => {
            toast.error(message || "Failed to redo containment change");
          },
        },
      );
      return;
    }

    persistCurrentLayouts();
  }, [
    createClassElement,
    createElement,
    persistCurrentLayouts,
    queryClient,
    updateElement,
  ]);

  return { undo, redo };
}
