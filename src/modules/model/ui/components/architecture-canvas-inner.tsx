"use client";

import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  getNodesBounds,
  MiniMap,
  type OnNodeDrag,
  Panel,
  ReactFlow,
  useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useQueryClient } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import {
  type DragEventHandler,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { reconnectArchitecturePort } from "../../presentation/server-actions/reconnect-architecture-port";
import { ConnectionPolicy } from "../../domain/policies/connection";
import { getElementPlacementError } from "../actions/element-actions";
import { useConnectElements } from "../clients/connect-elements";
import { useCreateElement } from "../clients/create-element";
import { getDiagramByIdKey } from "../clients/get-diagram-by-id";
import { getElementRelationsKey } from "../clients/get-element-relations";
import { getElementsByModelIdKey } from "../clients/get-elements-by-model-id";
import { getRelationshipsByModelIdKey } from "../clients/get-relationships-by-model-id";
import { useUpdateDiagramLayout } from "../clients/update-diagram-layout";
import { useUpdateElement } from "../clients/update-element";
import {
  buildArchEdges,
  buildArchNodes,
  cascadePosition,
  includeArchitectureDetails,
  nodesToArchLayouts,
  sortNodesParentsFirst,
} from "../helpers/arch-canvas";
import {
  ARCHITECTURE_FILTERS,
  filterArchitecture,
} from "../helpers/architecture-filters";
import { buildChainOverlay, type ChainOverlay } from "../helpers/chain-overlay";
import {
  canNestOnDiagram,
  getConnectionFailureMessage,
  getDiagramPalette,
  getDiagramVisibleRelationshipTypes,
  isArchitectureBlank,
  isTreeBreakdownDiagram,
  planHierarchyConnection,
} from "../helpers/diagram";
import {
  getElementTypeInfo,
  getElementVisual,
  getNodeTypeForElement,
} from "../helpers/element";
import { getRelationshipTypeInfo } from "../helpers/relationship";
import { useCanvasBehaviour } from "../hooks/use-canvas-behaviour";
import { useSaveManager } from "../hooks/use-save-manager";
import { type CanvasNode, useCanvasStore } from "../stores/canvas";
import { useModelStore } from "../stores/model";
import { useCanEditActiveLayer, useWorkbenchStore } from "../stores/workbench";
import type { Diagram } from "../types/diagram";
import type { Element, ElementTypeValue } from "../types/element";
import type {
  Relationship,
  RelationshipTypeValue,
} from "../types/relationship";
import { ArchitectureEdge } from "./architecture-edge";
import { ArchitectureNode } from "./architecture-node";
import { ArchitectureTools } from "./architecture-tools";
import { ClassDiagramContextMenu } from "./class-diagram-context-menu";
import { ConnectionDialog } from "./connection-dialog";
import { HierarchyConnectionDialog } from "./hierarchy-connection-dialog";
import { ActorNode } from "./nodes/actor-node";
import { ComponentNode } from "./nodes/component-node";
import { DeploymentOccurrenceNode } from "./nodes/deployment-occurrence-node";
import { EntityNode } from "./nodes/entity-node";
import { FunctionNode } from "./nodes/function-node";
import { PortNode } from "./nodes/port-node";

const NODE_TYPES = {
  "port-node": PortNode,
  "deployment-occurrence-node": DeploymentOccurrenceNode,
  "architecture-node": ArchitectureNode,
  "actor-node": ActorNode,
  "entity-node": EntityNode,
  "function-node": FunctionNode,
  "component-node": ComponentNode,
} as const;

const EDGE_TYPES = {
  "architecture-edge": ArchitectureEdge,
} as const;

type ArchitectureCanvasInnerProps = {
  diagram: Diagram;
  elements: Element[];
  relationships: Relationship[];
};

function isActorType(type?: string): boolean {
  if (!type) return false;
  return type.endsWith("Actor");
}

const NAMED_EXCHANGE_TYPES = new Set<RelationshipTypeValue>([
  "FunctionalExchange",
  "OperationalExchange",
  "LogicalExchange",
  "PhysicalExchange",
  "ComponentExchange",
  "CommunicationMean",
  "SystemExchange",
]);

const CONTAINER_ELEMENT_TYPES = new Set<string>([
  "OperationalEntity",
  "System",
  "SystemComponent",
  "LogicalComponent",
  "PhysicalNode",
  "PhysicalComponent",
  "PhysicalPart",
]);

function getDefaultArchNodeSize(elementType: string): {
  width: number;
  height: number;
} {
  if (getElementTypeInfo(elementType).category === "port")
    return { width: 14, height: 14 };
  return CONTAINER_ELEMENT_TYPES.has(elementType)
    ? { width: 240, height: 140 }
    : { width: 160, height: 60 };
}

export function ArchitectureCanvasInner({
  diagram,
  elements,
  relationships,
}: ArchitectureCanvasInnerProps) {
  const locale = useLocale();
  const isFa = locale === "fa";

  // RBAC: without `edit<layer>` the canvas is fully static (no drop, no
  // connect, no drag-persist, no delete key, no mutating menu items).
  const canEdit = useCanEditActiveLayer();

  const { screenToFlowPosition, getViewport } = useReactFlow();
  const { notifyChange } = useSaveManager();
  const createElement = useCreateElement();
  const updateElement = useUpdateElement();
  const connectElements = useConnectElements();
  const updateDiagramLayout = useUpdateDiagramLayout();
  const relationQueryClient = useQueryClient();
  const visibleRelationshipIdsRef = useRef<string[] | null>(
    diagram.visibleRelationshipIds ?? null,
  );
  const [visibleRelationshipIds, setVisibleRelationshipIds] = useState<
    string[] | null
  >(diagram.visibleRelationshipIds ?? null);
  const [pendingHierarchy, setPendingHierarchy] = useState<{
    childId: string;
    parentId: string;
    childName: string;
    parentName: string;
  } | null>(null);

  const saveVisibleRelationships = useCallback(
    (ids: string[] | null) => {
      if (!diagram.id) return;
      const previous = visibleRelationshipIdsRef.current;
      visibleRelationshipIdsRef.current = ids;
      setVisibleRelationshipIds(ids);
      updateDiagramLayout.mutate(
        { id: diagram.id, visibleRelationshipIds: ids },
        {
          onSuccess: () => {
            relationQueryClient.invalidateQueries({
              queryKey: getDiagramByIdKey(diagram.id),
            });
          },
          onError: ({ message }) => {
            visibleRelationshipIdsRef.current = previous;
            setVisibleRelationshipIds(previous);
            toast.error(
              message ||
                (isFa
                  ? "خطا در ذخیرهٔ روابط نمودار"
                  : "Error saving diagram relationships"),
            );
          },
        },
      );
    },
    [diagram.id, updateDiagramLayout, isFa, relationQueryClient],
  );

  const createRelationship = useCallback(
    (payload: {
      name: string;
      description?: string;
      sourceElementId: string;
      targetElementId: string;
      type: RelationshipTypeValue;
    }) => {
      const {
        modelId,
        nodes: preNodes,
        edges: preEdges,
        pushHistory,
        addEdge,
      } = useCanvasStore.getState();
      if (!modelId) return;

      const resolvedName =
        payload.name.trim() || getRelationshipTypeInfo(payload.type).label;

      connectElements.mutate(
        {
          modelId,
          diagramId: diagram.id,
          name: resolvedName,
          description: payload.description,
          relationshipType: payload.type,
          sourceElementId: payload.sourceElementId,
          targetElementId: payload.targetElementId,
        },
        {
          onSuccess: ({ data: relationship }) => {
            pushHistory(
              {
                kind: "create-arch-relationship",
                relationshipId: relationship.id,
                modelId,
              },
              { nodes: preNodes, edges: preEdges },
            );
            relationQueryClient.invalidateQueries({
              queryKey: getRelationshipsByModelIdKey(modelId),
            });
            const current = visibleRelationshipIdsRef.current;
            if (current !== null)
              saveVisibleRelationships([...current, relationship.id]);
            if (
              !preNodes.some((node) => node.id === payload.sourceElementId) ||
              !preNodes.some((node) => node.id === payload.targetElementId)
            )
              return;
            addEdge({
              id: relationship.id,
              type: "architecture-edge",
              source: payload.sourceElementId,
              target: payload.targetElementId,
              data: {
                modelId,
                name: relationship.name,
                relationshipId: relationship.id,
                relationshipType: relationship.type,
                description: relationship.description ?? "",
              },
            });
          },
          onError: ({ message }) => {
            toast.error(
              message ||
                (isFa ? "خطا در ایجاد رابطه" : "Error creating relationship"),
            );
          },
        },
      );
    },
    [
      connectElements,
      diagram.id,
      isFa,
      saveVisibleRelationships,
      relationQueryClient,
    ],
  );

  const {
    reactFlowRef,
    nodes,
    edges,
    diagramId,
    modelId,
    pendingConnection,
    selectNode,
    pushHistory,
    addNode,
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
  } = useCanvasBehaviour({
    onConfirm: (type, name, description) => {
      if (!pendingConnection) return;
      createRelationship({
        name,
        description,
        type,
        sourceElementId: pendingConnection.sourceNodeId,
        targetElementId: pendingConnection.targetNodeId,
      });
    },
  });

  // Initialize canvas on diagram mount and clean up on unmount
  useEffect(() => {
    initCanvas(diagram.id, diagram.modelId, [], []);
    return () => reset();
  }, [initCanvas, reset, diagram.id, diagram.modelId]);

  // Keep canvas synchronized when server query data updates (add/delete/rename from explorer, undo/redo, etc.)
  useEffect(() => {
    setVisibleRelationshipIds(diagram.visibleRelationshipIds ?? null);
    visibleRelationshipIdsRef.current = diagram.visibleRelationshipIds ?? null;

    const serverNodes = buildArchNodes(
      elements,
      diagram.elementLayouts,
      diagram.modelId,
      diagram.type,
      relationships,
    );
    const serverNodeById = new Map(serverNodes.map((n) => [n.id, n]));
    const elementById = new Map(elements.map((e) => [e.id, e]));
    const hasPendingLocalChanges = useModelStore.getState().pendingChanges > 0;
    const existingNodes = useCanvasStore.getState().nodes;
    const existingById = new Map(existingNodes.map((n) => [n.id, n]));

    const mergedNodes: CanvasNode[] = [];
    for (const serverNode of serverNodes) {
      const existing = existingById.get(serverNode.id);
      if (existing && (hasPendingLocalChanges || existing.resizing)) {
        mergedNodes.push({
          ...existing,
          data: serverNode.data,
          parentId: serverNode.parentId,
          extent: serverNode.extent,
        });
      } else if (existing) {
        mergedNodes.push({
          ...serverNode,
          selected: existing.selected,
        });
      } else {
        mergedNodes.push(serverNode);
      }
    }

    // Preserve optimistically added nodes that exist in `elements` while layout save is still in flight
    for (const existing of existingNodes) {
      if (!serverNodeById.has(existing.id) && elementById.has(existing.id)) {
        mergedNodes.push(existing);
      }
    }

    const sortedNodes = sortNodesParentsFirst(mergedNodes);
    const nodeIds = new Set(sortedNodes.map((n) => n.id));
    const nextEdges = buildArchEdges(
      relationships,
      nodeIds,
      diagram.modelId,
      diagram.type,
      elements,
      diagram.visibleRelationshipIds,
    );

    const store = useCanvasStore.getState();
    store.setNodes(sortedNodes);
    store.setEdges(nextEdges);
  }, [
    elements,
    relationships,
    diagram.elementLayouts,
    diagram.visibleRelationshipIds,
    diagram.modelId,
    diagram.type,
  ]);

  const showArchitectureDetails = () => {
    const { nodes: diagramNodes, edges: diagramEdges } =
      useCanvasStore.getState();
    const layouts = nodesToArchLayouts(diagramNodes);
    const expanded = includeArchitectureDetails(
      layouts,
      elements,
      relationships,
    );
    if (expanded.length === layouts.length) {
      toast.info(
        isFa
          ? "همهٔ جزئیات موجود نمایش داده شده‌اند"
          : "All available details are already shown",
      );
      return;
    }
    updateDiagramLayout.mutate(
      { id: diagram.id, elementLayouts: expanded },
      {
        onSuccess: () => {
          pushHistory(
            { kind: "layout" },
            { nodes: diagramNodes, edges: diagramEdges },
          );
          relationQueryClient.invalidateQueries({
            queryKey: getDiagramByIdKey(diagram.id),
          });
        },
        onError: ({ message }) => toast.error(message),
      },
    );
  };

  const insertArchitectureContext = (
    ids: string[],
    relationshipIds: string[] = [],
  ) => {
    const { nodes: diagramNodes, edges: diagramEdges } =
      useCanvasStore.getState();
    const layouts = nodesToArchLayouts(diagramNodes);
    const existing = new Set(layouts.map((layout) => layout.elementId));
    const requested = new Set(ids);
    const allowed = getDiagramPalette(diagram.type).elementTypes;
    const byId = new Map(elements.map((element) => [element.id, element]));
    for (const id of requested) {
      if (existing.has(id)) continue;
      const element = byId.get(id);
      if (!element || !allowed.includes(element.type)) continue;
      if (
        element.parentId &&
        getElementTypeInfo(element.type).category === "port"
      ) {
        requested.add(element.parentId);
      }
      layouts.push({
        elementId: id,
        position: cascadePosition(layouts.length),
        size: getDefaultArchNodeSize(element.type),
      });
      existing.add(id);
    }
    const current = visibleRelationshipIdsRef.current;
    updateDiagramLayout.mutate(
      {
        id: diagram.id,
        elementLayouts: layouts,
        ...(current === null
          ? {}
          : {
              visibleRelationshipIds: [
                ...new Set([...current, ...relationshipIds]),
              ],
            }),
      },
      {
        onSuccess: () => {
          pushHistory(
            { kind: "layout" },
            { nodes: diagramNodes, edges: diagramEdges },
          );
          relationQueryClient.invalidateQueries({
            queryKey: getDiagramByIdKey(diagram.id),
          });
        },
        onError: ({ message }) => toast.error(message),
      },
    );
  };

  const removeFromView = (elementId: string) => {
    const { nodes: diagramNodes, edges: diagramEdges } =
      useCanvasStore.getState();
    const removed = new Set([elementId]);
    for (const node of sortNodesParentsFirst(diagramNodes)) {
      if (node.parentId && removed.has(node.parentId)) removed.add(node.id);
    }
    const layoutsById = new Map(
      diagram.elementLayouts.map(layout => [layout.elementId, layout]),
    );
    for (const layout of nodesToArchLayouts(diagramNodes)) {
      layoutsById.set(layout.elementId, { ...layoutsById.get(layout.elementId), ...layout });
    }
    for (const id of removed) layoutsById.delete(id);
    const layouts = [...layoutsById.values()];
    updateDiagramLayout.mutate(
      { id: diagram.id, elementLayouts: layouts },
      {
        onSuccess: () => {
          pushHistory(
            { kind: "layout" },
            { nodes: diagramNodes, edges: diagramEdges },
          );
          const store = useCanvasStore.getState();
          store.setNodes(diagramNodes.filter((node) => !removed.has(node.id)));
          store.setEdges(
            diagramEdges.filter(
              (edge) => !removed.has(edge.source) && !removed.has(edge.target),
            ),
          );
          relationQueryClient.invalidateQueries({
            queryKey: getDiagramByIdKey(diagram.id),
          });
        },
        onError: ({ message }) => toast.error(message),
      },
    );
  };

  const toggleRelationshipVisibility = useCallback(
    (relationshipId: string, checked: boolean) => {
      const currentIds =
        visibleRelationshipIdsRef.current ??
        useCanvasStore
          .getState()
          .edges.filter(
            (edge) =>
              !(edge.data && "hierarchy" in edge.data && edge.data.hierarchy),
          )
          .map((edge) => edge.id);
      const nextIds = checked
        ? [...new Set([...currentIds, relationshipId])]
        : currentIds.filter((id) => id !== relationshipId);
      saveVisibleRelationships(nextIds);
      const currentNodes = useCanvasStore.getState().nodes;
      const nodeIds = new Set(currentNodes.map((node) => node.id));
      const existingEdges = useCanvasStore.getState().edges;
      const knownRelationships = [...relationships];
      for (const edge of existingEdges) {
        if (
          !edge.data ||
          ("hierarchy" in edge.data && edge.data.hierarchy) ||
          knownRelationships.some((rel) => rel.id === edge.id)
        )
          continue;
        knownRelationships.push({
          id: edge.id,
          name: edge.data.name,
          description: edge.data.description,
          type: edge.data.relationshipType,
          sourceElementId: edge.source,
          targetElementId: edge.target,
        } as Relationship);
      }
      useCanvasStore
        .getState()
        .setEdges(
          buildArchEdges(
            knownRelationships,
            nodeIds,
            diagram.modelId,
            diagram.type,
            elements,
            nextIds,
          ),
        );
    },
    [
      saveVisibleRelationships,
      relationships,
      diagram.modelId,
      diagram.type,
      elements,
    ],
  );

  const confirmHierarchy = useCallback(() => {
    if (!pendingHierarchy || !modelId) return;
    const { childId, parentId, childName } = pendingHierarchy;
    const childNode = useCanvasStore
      .getState()
      .nodes.find((node) => node.id === childId);
    if (!childNode) return;

    updateElement.mutate(
      {
        id: childId,
        name: childNode.data.name,
        description: childNode.data.description ?? "",
        parentId,
      },
      {
        onSuccess: () => {
          const store = useCanvasStore.getState();
          store.updateNodeData(childId, { parentId });
          const current = useCanvasStore.getState();
          const nodeIds = new Set(current.nodes.map((node) => node.id));
          const hierarchyElements = current.nodes.map((node) => ({
            id: node.id,
            parentId: node.data.parentId,
          }));
          const hierarchyEdges = buildArchEdges(
            [],
            nodeIds,
            modelId,
            diagram.type,
            hierarchyElements,
            [],
          );
          current.setEdges([
            ...current.edges.filter(
              (edge) =>
                !(edge.data && "hierarchy" in edge.data && edge.data.hierarchy),
            ),
            ...hierarchyEdges,
          ]);
          queryClient.invalidateQueries({ queryKey: ["workbench-data"] });
          setPendingHierarchy(null);
          toast.success(
            isFa
              ? `«${childName}» به ساختار شکست اضافه شد.`
              : `Added "${childName}" to the breakdown.`,
          );
        },
        onError: ({ message }) =>
          toast.error(
            message ||
              (isFa
                ? "خطا در تغییر ساختار فعالیت"
                : "Could not update the hierarchy"),
          ),
      },
    );
  }, [
    pendingHierarchy,
    modelId,
    updateElement,
    diagram.type,
    queryClient,
    isFa,
  ]);

  const handleConnect = useCallback(
    (connection: { source?: string | null; target?: string | null }) => {
      if (!connection.source || !connection.target) return;

      const currentNodes = useCanvasStore.getState().nodes;
      const sourceNode = currentNodes.find((n) => n.id === connection.source);
      const targetNode = currentNodes.find((n) => n.id === connection.target);
      if (!sourceNode || !targetNode) return;

      const sourceType = getElementTypeInfo(sourceNode.data.elementType).value;
      const targetType = getElementTypeInfo(targetNode.data.elementType).value;
      if (!sourceType || !targetType) return;

      const activeTab = useWorkbenchStore
        .getState()
        .tabs.find((t) => t.diagramId === diagramId);
      const diagramType = activeTab?.type ?? diagram.type;
      const diagramPalette = getDiagramPalette(diagramType);

      if (isTreeBreakdownDiagram(diagramType)) {
        const parentIds = new Map(
          elements.map((element) => [element.id, element.parentId]),
        );
        for (const node of currentNodes) {
          parentIds.set(node.id, node.data.parentId ?? null);
        }
        const plan = planHierarchyConnection(
          { id: sourceNode.id, type: sourceType },
          { id: targetNode.id, type: targetType },
          diagramType,
          [...parentIds].map(([id, parentId]) => ({ id, parentId })),
        );
        if (plan === "valid") {
          setPendingHierarchy({
            childId: sourceNode.id,
            parentId: targetNode.id,
            childName: sourceNode.data.name,
            parentName: targetNode.data.name,
          });
        } else if (plan === "already-parent") {
          toast.info(
            isFa
              ? "این عنصر از قبل زیرمجموعهٔ عنصر مقصد است."
              : "This element is already a child of the target.",
          );
        } else if (plan === "cycle" || plan === "self") {
          toast.error(
            isFa
              ? "ساختار شکست نمی‌تواند دور یا اتصال به خود داشته باشد."
              : "A breakdown cannot contain a cycle or self-link.",
          );
        } else {
          toast.error(
            getConnectionFailureMessage(
              sourceType,
              targetType,
              diagramType,
              isFa,
            ),
          );
        }
        return;
      }

      let allowedTypes = ConnectionPolicy.getAllowedTypes(
        sourceType,
        targetType,
      ).map((rt) => rt.value) as RelationshipTypeValue[];

      const connectsPorts =
        getElementTypeInfo(sourceType).category === "port" &&
        getElementTypeInfo(targetType).category === "port";
      const isAvailable = (
        type: RelationshipTypeValue,
        destination: ElementTypeValue,
      ) =>
        diagramPalette.relationshipTypes.includes(type) &&
        (!isArchitectureBlank(diagramType) ||
          diagramType === "OAB" ||
          !ConnectionPolicy.usesPortEndpoints(type) ||
          connectsPorts) &&
        (!isArchitectureBlank(diagramType) ||
          !ConnectionPolicy.usesInterfaceContract(type) ||
          getElementTypeInfo(destination).category === "interface");
      // Filter by active diagram's allowed relationship types
      allowedTypes = allowedTypes.filter((type) =>
        isAvailable(type, targetType),
      );

      let effectiveSource = connection.source;
      let effectiveTarget = connection.target;

      if (allowedTypes.length === 0) {
        let reverseAllowed = ConnectionPolicy.getAllowedTypes(
          targetType,
          sourceType,
        ).map((rt) => rt.value) as RelationshipTypeValue[];

        reverseAllowed = reverseAllowed.filter(
          (type) =>
            isAvailable(type, sourceType) &&
            !(connectsPorts && type === "FunctionalExchange"),
        );

        if (reverseAllowed.length > 0) {
          allowedTypes = reverseAllowed;
          effectiveSource = connection.target;
          effectiveTarget = connection.source;
        }
      }

      if (allowedTypes.length === 0) {
        toast.error(
          getConnectionFailureMessage(
            sourceType,
            targetType,
            diagramType,
            isFa,
          ),
        );
        return;
      }

      if (
        allowedTypes.length === 1 &&
        !NAMED_EXCHANGE_TYPES.has(allowedTypes[0])
      ) {
        createRelationship({
          name: allowedTypes[0],
          type: allowedTypes[0],
          sourceElementId: effectiveSource,
          targetElementId: effectiveTarget,
        });
        return;
      }

      setPendingConnection({
        allowedTypes,
        sourceNodeId: effectiveSource,
        targetNodeId: effectiveTarget,
      });
    },
    [
      setPendingConnection,
      createRelationship,
      diagramId,
      diagram.type,
      isFa,
      elements,
    ],
  );

  const findContainerAtPosition = useCallback(
    (
      nodes: Array<{
        id: string;
        position: { x: number; y: number };
        parentId?: string;
        style?: { width?: number | string; height?: number | string };
        measured?: { width?: number; height?: number };
        width?: number;
        height?: number;
        data: { elementType?: string };
      }>,
      pos: { x: number; y: number },
      draggedType: string,
      diagramType?: string,
      excludeNodeId?: string,
      relation?: "Allocation" | "DeploymentLink",
    ): {
      id: string;
      absPosition: { x: number; y: number };
      size: { width: number; height: number };
    } | null => {
      const nodesById = new Map(nodes.map((n) => [n.id, n]));
      const getAbs = (
        node: (typeof nodes)[number],
      ): { x: number; y: number } => {
        let x = node.position.x;
        let y = node.position.y;
        let current = node;
        const visited = new Set<string>();
        while (current.parentId && !visited.has(current.parentId)) {
          visited.add(current.parentId);
          const parent = nodesById.get(current.parentId);
          if (!parent) break;
          x += parent.position.x;
          y += parent.position.y;
          current = parent;
        }
        return { x, y };
      };

      const isDescendantOf = (
        candidateId: string,
        ancestorId: string,
      ): boolean => {
        let cur = nodesById.get(candidateId);
        const seen = new Set<string>();
        while (cur?.parentId && !seen.has(cur.parentId)) {
          if (cur.parentId === ancestorId) return true;
          seen.add(cur.parentId);
          cur = nodesById.get(cur.parentId);
        }
        return false;
      };

      const candidates: Array<{
        id: string;
        absPosition: { x: number; y: number };
        size: { width: number; height: number };
        area: number;
      }> = [];

      for (const node of nodes) {
        if (
          excludeNodeId &&
          (node.id === excludeNodeId || isDescendantOf(node.id, excludeNodeId))
        ) {
          continue;
        }
        const elType = node.data?.elementType;
        if (!elType) continue;

        if (relation) {
          if (
            !ConnectionPolicy.getAllowedTypes(draggedType, elType).some(
              (type) => type.value === relation,
            )
          )
            continue;
        } else if (diagramType) {
          if (
            isArchitectureBlank(diagramType) &&
            getElementTypeInfo(draggedType).category === "function"
          )
            continue;
          if (!canNestOnDiagram(draggedType, elType, diagramType)) {
            continue;
          }
        } else {
          if (isActorType(elType)) continue;
        }

        const parseDim = (val: unknown): number | undefined => {
          if (typeof val === "number" && Number.isFinite(val) && val > 0)
            return val;
          if (typeof val === "string") {
            const parsed = parseFloat(val);
            if (Number.isFinite(parsed) && parsed > 0) return parsed;
          }
          return undefined;
        };

        const width =
          parseDim(node.width) ??
          parseDim(node.style?.width) ??
          parseDim(node.measured?.width) ??
          160;
        const height =
          parseDim(node.height) ??
          parseDim(node.style?.height) ??
          parseDim(node.measured?.height) ??
          60;

        const abs = getAbs(node);
        if (
          pos.x >= abs.x &&
          pos.x <= abs.x + width &&
          pos.y >= abs.y &&
          pos.y <= abs.y + height
        ) {
          candidates.push({
            id: node.id,
            absPosition: abs,
            size: { width, height },
            area: width * height,
          });
        }
      }

      if (candidates.length === 0) return null;
      candidates.sort((a, b) => a.area - b.area);
      return {
        id: candidates[0].id,
        absPosition: candidates[0].absPosition,
        size: candidates[0].size,
      };
    },
    [],
  );

  const handleExplorerDrop = useCallback(
    (rawData: string, position: { x: number; y: number }) => {
      if (!modelId || !diagramId) return;

      try {
        const { elementId, elementType, name, status, description } =
          JSON.parse(rawData) as {
            elementId: string;
            elementType: ElementTypeValue;
            name: string;
            status?: Element["status"];
            description?: string;
          };

        const currentNodes = useCanvasStore.getState().nodes;
        if (currentNodes.some((n) => n.id === elementId)) {
          toast.info(
            isFa
              ? `«${name}» قبلاً روی این دیاگرام قرار دارد`
              : `"${name}" is already on this diagram`,
          );
          return;
        }

        const activeTab = useWorkbenchStore
          .getState()
          .tabs.find((t) => t.diagramId === diagramId);
        const diagramType = activeTab?.type ?? diagram.type;
        const placementError = getElementPlacementError(
          name,
          elementType,
          diagramType,
          locale,
        );
        if (placementError) {
          toast.error(placementError);
          return;
        }

        const preNodes = currentNodes;
        const preEdges = useCanvasStore.getState().edges;

        const targetContainer = findContainerAtPosition(
          currentNodes,
          position,
          elementType,
          diagramType,
          elementId,
        );
        const port = getElementTypeInfo(elementType).category === "port";
        const existingOwner = port
          ? elements.find((element) => element.id === elementId)?.parentId
          : undefined;
        if (
          port &&
          (!targetContainer || targetContainer.id !== existingOwner)
        ) {
          toast.error(
            isFa
              ? "پورت را روی عنصر مالک آن قرار دهید"
              : "Place the port on its owning element",
          );
          return;
        }
        const parentId = targetContainer?.id;
        const defaultSize = getDefaultArchNodeSize(elementType);
        const nodePos = targetContainer
          ? {
              x: Math.max(
                10,
                Math.min(
                  position.x - targetContainer.absPosition.x,
                  Math.max(
                    10,
                    targetContainer.size.width - defaultSize.width - 10,
                  ),
                ),
              ),
              y: Math.max(
                28,
                Math.min(
                  position.y - targetContainer.absPosition.y,
                  Math.max(
                    28,
                    targetContainer.size.height - defaultSize.height - 10,
                  ),
                ),
              ),
            }
          : position;

        const newNode: CanvasNode = {
          id: elementId,
          type: getNodeTypeForElement(elementType),
          position: nodePos,
          width: defaultSize.width,
          height: defaultSize.height,
          parentId,
          extent: parentId ? "parent" : undefined,
          zIndex: parentId ? 1 : 0,
          data: {
            name,
            elementId,
            elementType,
            modelId: String(modelId),
            description: description ?? "",
            status: status ?? "DRAFT",
            parentId,
          },
        };

        const nextLayouts = nodesToArchLayouts(
          sortNodesParentsFirst([...currentNodes, newNode]),
        );

        const savePlacement = () =>
          updateDiagramLayout.mutate(
            {
              id: String(diagramId),
              elementLayouts: nextLayouts,
            },
            {
              onSuccess: () => {
                pushHistory(
                  parentId
                    ? {
                        kind: "reparent-arch-element",
                        elementId,
                        name,
                        description: description ?? "",
                        prevParentId: null,
                        nextParentId: parentId,
                      }
                    : { kind: "layout" },
                  { nodes: preNodes, edges: preEdges },
                );
                addNode(newNode);
                selectNode(elementId);
                queryClient.invalidateQueries({
                  queryKey: getElementRelationsKey(elementId),
                });
                queryClient.invalidateQueries({
                  queryKey: getDiagramByIdKey(String(diagramId)),
                });
                queryClient.invalidateQueries({ queryKey: ["workbench-data"] });
                toast.success(
                  isFa
                    ? `«${name}» به دیاگرام اضافه شد`
                    : `Added "${name}" to diagram`,
                );
              },
              onError: ({ message }) =>
                toast.error(
                  message ||
                    (isFa
                      ? "خطا در افزودن عنصر به دیاگرام"
                      : "Error adding element to diagram"),
                ),
            },
          );

        if (parentId && !port) {
          updateElement.mutate(
            { id: elementId, name, description: description ?? "", parentId },
            {
              onSuccess: () => savePlacement(),
              onError: ({ message }) =>
                toast.error(
                  message ||
                    (isFa
                      ? "خطا در دربرگیری عنصر"
                      : "Error containing element"),
                ),
            },
          );
        } else {
          savePlacement();
        }
      } catch {
        // ignore parse errors
      }
    },
    [
      modelId,
      diagramId,
      pushHistory,
      updateElement,
      updateDiagramLayout,
      addNode,
      selectNode,
      queryClient,
      locale,
      isFa,
      diagram.type,
      findContainerAtPosition,
      elements,
    ],
  );

  const handlePaletteDrop = useCallback(
    (elementType: string, position: { x: number; y: number }) => {
      if (!modelId || !diagramId) return;

      const activeTab = useWorkbenchStore
        .getState()
        .tabs.find((t) => t.diagramId === diagramId);
      const diagramType = activeTab?.type ?? diagram.type;

      const elementTypeInfo = getElementTypeInfo(elementType);
      const preNodes = useCanvasStore.getState().nodes;
      const preEdges = useCanvasStore.getState().edges;
      const targetContainer = findContainerAtPosition(
        preNodes,
        position,
        elementType,
        diagramType,
      );
      if (elementTypeInfo.category === "port" && !targetContainer) {
        toast.error(
          isFa
            ? "پورت را روی عنصر مالک آن قرار دهید"
            : "Drop the port on a compatible owning element",
        );
        return;
      }
      const parentId = targetContainer?.id;
      const defaultSize = getDefaultArchNodeSize(elementType);
      const nodePos = targetContainer
        ? {
            x: Math.max(
              10,
              Math.min(
                position.x - targetContainer.absPosition.x,
                Math.max(
                  10,
                  targetContainer.size.width - defaultSize.width - 10,
                ),
              ),
            ),
            y: Math.max(
              28,
              Math.min(
                position.y - targetContainer.absPosition.y,
                Math.max(
                  28,
                  targetContainer.size.height - defaultSize.height - 10,
                ),
              ),
            ),
          }
        : position;

      createElement.mutate(
        {
          type: elementType as ElementTypeValue,
          layer: elementTypeInfo.layer,
          modelId: String(modelId),
          name: elementTypeInfo.label,
          parentId,
        },
        {
          onSuccess: ({ data: element }) => {
            pushHistory(
              {
                kind: "create-arch-element",
                elementId: element.id,
                modelId: String(modelId),
                elementType: element.type,
                layer: elementTypeInfo.layer,
                name: element.name,
                description: element.description,
                parentId: parentId ?? null,
              },
              { nodes: preNodes, edges: preEdges },
            );

            const newNode: CanvasNode = {
              id: element.id,
              type: getNodeTypeForElement(element.type),
              position: nodePos,
              width: defaultSize.width,
              height: defaultSize.height,
              parentId,
              extent: parentId ? "parent" : undefined,
              zIndex: parentId ? 1 : 0,
              data: {
                name: element.name,
                elementId: element.id,
                elementType: element.type,
                modelId: String(modelId),
                description: element.description,
                status: element.properties.status,
                parentId: parentId ?? undefined,
              },
            };

            addNode(newNode);
            selectNode(element.id);

            // Save layout in background (addNode already added the new node to store)
            const currentNodesAfter = useCanvasStore.getState().nodes;
            const elementLayouts = nodesToArchLayouts(currentNodesAfter);

            updateDiagramLayout.mutate(
              {
                id: String(diagramId),
                elementLayouts,
              },
              {
                onSuccess: () => {
                  queryClient.invalidateQueries({
                    queryKey: ["workbench-data"],
                  });
                  queryClient.invalidateQueries({
                    queryKey: getElementsByModelIdKey(String(modelId)),
                  });
                  queryClient.invalidateQueries({
                    queryKey: getDiagramByIdKey(String(diagramId)),
                  });
                },
                onError: ({ message }) => {
                  toast.error(
                    message ||
                      (isFa ? "خطا در ذخیره چیدمان" : "Error saving layout"),
                  );
                },
              },
            );
          },
          onError: ({ message }) => {
            toast.error(
              message || (isFa ? "خطا در افزودن عنصر" : "Error adding element"),
            );
          },
        },
      );
    },
    [
      modelId,
      diagramId,
      pushHistory,
      createElement,
      updateDiagramLayout,
      addNode,
      queryClient,
      isFa,
      diagram.type,
      selectNode,
      findContainerAtPosition,
    ],
  );

  const handleDrop: DragEventHandler<HTMLDivElement> = useCallback(
    (event) => {
      event.preventDefault();
      if (!canEdit) return;
      if (!reactFlowRef.current || !modelId || !diagramId) return;

      const flowPos = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      const explorerData = event.dataTransfer.getData(
        "application/explorer-element",
      );
      if (explorerData) {
        const defaultSize = (() => {
          try {
            const parsed = JSON.parse(explorerData) as { elementType?: string };
            return getDefaultArchNodeSize(parsed.elementType ?? "");
          } catch {
            return { width: 160, height: 60 };
          }
        })();
        handleExplorerDrop(explorerData, {
          x: flowPos.x - defaultSize.width / 2,
          y: flowPos.y - defaultSize.height / 2,
        });
        return;
      }

      const elementType = event.dataTransfer.getData(
        "application/element-type",
      );
      if (!elementType) return;

      const defaultSize = getDefaultArchNodeSize(elementType);
      handlePaletteDrop(elementType, {
        x: flowPos.x - defaultSize.width / 2,
        y: flowPos.y - defaultSize.height / 2,
      });
    },
    [
      canEdit,
      reactFlowRef,
      modelId,
      diagramId,
      screenToFlowPosition,
      handleExplorerDrop,
      handlePaletteDrop,
    ],
  );

  const handleArchNodeDragStop: OnNodeDrag<CanvasNode> = useCallback(
    (event, node, draggedNodes) => {
      onNodeDragStop(event, node, draggedNodes);

      if (!canEdit || !modelId || !diagramId) return;
      if (node.parentId) return;

      const activeTab = useWorkbenchStore
        .getState()
        .tabs.find((t) => t.diagramId === diagramId);
      const diagramType = activeTab?.type ?? diagram.type;
      if (isTreeBreakdownDiagram(diagramType)) return;

      const currentNodes = useCanvasStore.getState().nodes;
      const elType = String(node.data?.elementType ?? "");
      const nodeW = node.width ?? node.measured?.width ?? 160;
      const nodeH = node.height ?? node.measured?.height ?? 60;
      const centerPos = {
        x: node.position.x + nodeW / 2,
        y: node.position.y + nodeH / 2,
      };

      if (isArchitectureBlank(diagramType)) {
        const relation =
          diagramType === "PAB" &&
          (elType === "PhysicalComponent" || elType === "PhysicalPart")
            ? "DeploymentLink"
            : getElementTypeInfo(elType).category === "function" ||
                elType === "OperationalRole"
              ? "Allocation"
              : undefined;
        if (relation) {
          const owner = findContainerAtPosition(
            currentNodes,
            centerPos,
            elType,
            diagramType,
            node.id,
            relation,
          );
          if (owner) {
            if (
              !relationships.some(
                (edge) =>
                  edge.type === relation &&
                  edge.sourceElementId === node.id &&
                  edge.targetElementId === owner.id,
              )
            ) {
              createRelationship({
                name: getRelationshipTypeInfo(relation).label,
                type: relation,
                sourceElementId: node.id,
                targetElementId: owner.id,
              });
            }
            return;
          }
        }
      }

      const targetContainer = findContainerAtPosition(
        currentNodes,
        centerPos,
        elType,
        diagramType,
        node.id,
      );
      if (!targetContainer) return;

      const relPos = {
        x: Math.max(
          10,
          Math.min(
            node.position.x - targetContainer.absPosition.x,
            Math.max(10, targetContainer.size.width - nodeW - 10),
          ),
        ),
        y: Math.max(
          28,
          Math.min(
            node.position.y - targetContainer.absPosition.y,
            Math.max(28, targetContainer.size.height - nodeH - 10),
          ),
        ),
      };

      const store = useCanvasStore.getState();
      store.annotateLastHistory({
        kind: "reparent-arch-element",
        elementId: node.id,
        name: node.data.name,
        description: node.data.description,
        prevParentId: null,
        nextParentId: targetContainer.id,
      });
      store.updateNode(node.id, {
        parentId: targetContainer.id,
        extent: "parent",
        zIndex: 1,
        position: relPos,
        data: {
          ...node.data,
          parentId: targetContainer.id,
        },
      });
      // Re-sort so parent precedes child
      store.setNodes(useCanvasStore.getState().nodes);

      updateElement.mutate(
        {
          id: node.id,
          name: node.data.name,
          description: node.data.description ?? "",
          parentId: targetContainer.id,
        },
        {
          onSuccess: () => {
            notifyChange();
          },
          onError: ({ message }) => {
            toast.error(
              message ||
                (isFa ? "خطا در دربرگیری عنصر" : "Error containing element"),
            );
          },
        },
      );
    },
    [
      onNodeDragStop,
      canEdit,
      modelId,
      diagramId,
      diagram.type,
      findContainerAtPosition,
      updateElement,
      notifyChange,
      relationships,
      createRelationship,
      isFa,
    ],
  );

  // Insert request from explorer (add existing element to diagram)
  const insertRequest = useCanvasStore((s) => s.insertRequest);
  useEffect(() => {
    if (!canEdit) return;
    if (!insertRequest) return;
    if (!diagramId || !modelId) return;

    const currentNodes = useCanvasStore.getState().nodes;
    if (currentNodes.some((n) => n.id === insertRequest.elementId)) {
      selectNode(insertRequest.elementId);
      clearInsertRequest();
      return;
    }

    const activeTab = useWorkbenchStore
      .getState()
      .tabs.find((t) => t.diagramId === diagramId);
    const diagramType = activeTab?.type ?? diagram.type;
    const placementError = getElementPlacementError(
      insertRequest.name,
      insertRequest.elementType,
      diagramType,
      locale,
    );
    if (placementError) {
      toast.error(placementError);
      clearInsertRequest();
      return;
    }

    const insertElement = elements.find(
      (element) => element.id === insertRequest.elementId,
    );
    if (
      getElementTypeInfo(insertRequest.elementType).category === "port" &&
      !currentNodes.some((node) => node.id === insertElement?.parentId)
    ) {
      toast.error(
        isFa
          ? "ابتدا عنصر مالک پورت را به دیاگرام اضافه کنید"
          : "First add the port's owning element to the diagram",
      );
      clearInsertRequest();
      return;
    }

    const preNodes = currentNodes;
    const preEdges = useCanvasStore.getState().edges;

    const position = cascadePosition(currentNodes.length);
    const defaultSize = getDefaultArchNodeSize(insertRequest.elementType);
    const existingLayouts = nodesToArchLayouts(currentNodes);

    updateDiagramLayout.mutate(
      {
        id: String(diagramId),
        elementLayouts: [
          ...existingLayouts,
          {
            position,
            elementId: insertRequest.elementId,
            size: defaultSize,
          },
        ],
      },
      {
        onSuccess: () => {
          pushHistory({ kind: "layout" }, { nodes: preNodes, edges: preEdges });
          addNode({
            id: insertRequest.elementId,
            type: getNodeTypeForElement(insertRequest.elementType),
            position,
            width: defaultSize.width,
            height: defaultSize.height,
            data: {
              name: insertRequest.name,
              elementId: insertRequest.elementId,
              elementType: insertRequest.elementType,
              modelId: String(modelId),
              description: insertRequest.description,
              status: insertRequest.status,
            },
          });
          selectNode(insertRequest.elementId);
          queryClient.invalidateQueries({
            queryKey: getElementRelationsKey(insertRequest.elementId),
          });
          queryClient.invalidateQueries({
            queryKey: getDiagramByIdKey(String(diagramId)),
          });
          queryClient.invalidateQueries({ queryKey: ["workbench-data"] });
        },
        onError: ({ message }) =>
          toast.error(
            message ||
              (isFa
                ? "خطا در افزودن عنصر به دیاگرام"
                : "Error adding element to diagram"),
          ),
      },
    );

    clearInsertRequest();
  }, [
    elements,
    canEdit,
    insertRequest,
    diagramId,
    modelId,
    pushHistory,
    updateDiagramLayout,
    addNode,
    selectNode,
    clearInsertRequest,
    queryClient,
    locale,
    isFa,
    diagram.type,
  ]);

  const [filters, setFilters] = useState(
    diagram.viewport.architectureFilters ?? [],
  );
  useEffect(() => {
    setFilters(diagram.viewport.architectureFilters ?? []);
  }, [diagram.viewport.architectureFilters]);
  const filtered = filterArchitecture(
    nodes,
    edges,
    filters,
    new Set(
      relationships.flatMap(
        (relationship) =>
          relationship.properties?.allocatedFunctionalExchangeIds ?? [],
      ),
    ),
  );
  const updateFilters = (filter: string, enabled: boolean) => {
    const next = enabled
      ? [...new Set([...filters, filter])]
      : filters.filter((value) => value !== filter);
    setFilters(next);
    if (!canEdit) return;
    updateDiagramLayout.mutate(
      {
        id: diagram.id,
        viewport: { ...getViewport(), architectureFilters: next },
      },
      {
        onSuccess: () =>
          relationQueryClient.invalidateQueries({
            queryKey: getDiagramByIdKey(diagram.id),
          }),
        onError: ({ message }) => {
          setFilters(filters);
          toast.error(message);
        },
      },
    );
  };

  const [chainPreview, setChainPreview] = useState<{
    diagramId: string;
    overlay: ChainOverlay;
    position: { x: number; y: number };
  }>();
  const showChain = (overlay: ChainOverlay) => {
    const bounds = getNodesBounds(nodes);
    setChainPreview({
      diagramId: diagram.id,
      overlay,
      position: { x: bounds.x, y: bounds.y + bounds.height + 80 },
    });
  };
  const chainOverlay =
    chainPreview?.diagramId === diagram.id
      ? buildChainOverlay(chainPreview.overlay, chainPreview.position)
      : undefined;

  const getNodeColor = useCallback(
    (node: { data?: { elementType?: string } }) => {
      const type = node?.data?.elementType;
      if (!type) return "#94a3b8";
      return (
        getElementVisual(type as ElementTypeValue)?.strokeColor || "#94a3b8"
      );
    },
    [],
  );

  return (
    <>
      <ClassDiagramContextMenu readOnly={!canEdit}>
        <div ref={reactFlowRef} className="flex-1 h-full w-full">
          <ReactFlow
            fitView
            nodes={
              chainOverlay
                ? [...filtered.nodes, ...chainOverlay.nodes]
                : filtered.nodes
            }
            edges={
              chainOverlay
                ? [...filtered.edges, ...chainOverlay.edges]
                : filtered.edges
            }
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            deleteKeyCode={canEdit ? "delete" : null}
            className="bg-background"
            onDrop={handleDrop}
            onNodeClick={onNodeClick}
            onEdgeClick={onEdgeClick}
            onDragOver={handleDragOver}
            onNodesChange={onNodesChange}
            onConnect={canEdit ? handleConnect : undefined}
            edgesReconnectable={false}
            onReconnect={canEdit ? async (edge, next) => {
              const end = next.source !== edge.source ? "source" : "target";
              const id = next[end];
              if (!id || id === edge[end]) return;
              const previous = relationships.find(r => r.id === edge.id);
              const destination = nodes.find(n => n.id === id);
              if (!previous || !destination || !modelId) return;
              const result = await reconnectArchitecturePort({modelId, edgeId:edge.id,end,
                portId:destination.data.elementId, previousPortId:end==="source"?previous.sourceElementId:previous.targetElementId});
              if (!result.success) return toast.error(result.message);
              await relationQueryClient.invalidateQueries({queryKey:getRelationshipsByModelIdKey(modelId)});
            } : undefined}
            connectionMode={
              isArchitectureBlank(diagram.type)
                ? ConnectionMode.Loose
                : ConnectionMode.Strict
            }
            onEdgesChange={onEdgesChange}
            onNodeDragStart={canEdit ? onNodeDragStart : undefined}
            onNodeDragStop={canEdit ? handleArchNodeDragStop : undefined}
            nodesDraggable={canEdit}
            nodesConnectable={canEdit}
            fitViewOptions={{ padding: 0.15 }}
          >
            {chainOverlay && (
              <Panel position="bottom-left" className="nodrag nopan">
                <button
                  type="button"
                  className="rounded border bg-card px-2 py-1 text-xs"
                  onClick={() => setChainPreview(undefined)}
                >
                  Hide sequence graph
                </button>
              </Panel>
            )}
            {isArchitectureBlank(diagram.type) && (
              <Panel position="top-left" className="nodrag nopan">
                <details className="max-w-60 rounded border bg-card px-2 py-1 text-xs shadow-sm">
                  <summary className="cursor-pointer">View filters</summary>
                  {ARCHITECTURE_FILTERS.filter(
                    ([id]) =>
                      (id !== "hide-roles" || diagram.type === "OAB") &&
                      (!["hide-unused-physical-ports","hide-node-components","hide-behavior-components","hide-port-allocations"].includes(id) || diagram.type === "PAB") &&
                      (!["hide-unused-function-ports","hide-unused-component-ports","hide-functional-exchange-names","hide-component-exchange-names","hide-physical-link-names"].includes(id) || diagram.type !== "OAB") &&
                      ((id !== "hide-physical-links" &&
                        id !== "hide-deployments") ||
                        diagram.type === "PAB"),
                  ).map(([id, label]) => (
                    <label className="flex items-center gap-2 py-1" key={id}>
                      <input
                        type="checkbox"
                        checked={filters.includes(id)}
                        disabled={canEdit && updateDiagramLayout.isPending}
                        onChange={(event) =>
                          updateFilters(id, event.target.checked)
                        }
                      />
                      {label}
                    </label>
                  ))}
                </details>
              </Panel>
            )}
            {canEdit && (
              <Panel position="top-right" className="nodrag nopan">
                <details className="w-64 rounded-md border bg-card shadow-sm text-xs">
                  <summary className="cursor-pointer px-3 py-2 font-medium">
                    {isFa ? "روابط این نمودار" : "Diagram relationships"}
                  </summary>
                  <div className="max-h-64 overflow-y-auto border-t p-2">
                    {isArchitectureBlank(diagram.type) && (
                      <button
                        type="button"
                        className="mb-2 w-full rounded border px-2 py-1 text-start hover:bg-muted"
                        onClick={showArchitectureDetails}
                        disabled={updateDiagramLayout.isPending}
                      >
                        {isFa
                          ? "نمایش تخصیص‌ها، استقرارها و پورت‌ها"
                          : "Show allocations, deployments and ports"}
                      </button>
                    )}
                    {isArchitectureBlank(diagram.type) && (
                      <ArchitectureTools
                        key={diagram.id}
                        diagramType={diagram.type}
                        modelId={diagram.modelId}
                        elements={elements}
                        relationships={relationships}
                        insertContext={insertArchitectureContext}
                        onShowChain={showChain}
                        removeFromView={removeFromView}
                        displayedElementIds={
                          new Set(nodes.map((node) => node.id))
                        }
                        createRelationship={createRelationship}
                        synchronized={visibleRelationshipIds === null}
                        onSynchronizationChange={(enabled) =>
                          saveVisibleRelationships(
                            enabled
                              ? null
                              : useCanvasStore
                                  .getState()
                                  .edges.flatMap((edge) =>
                                    edge.data &&
                                    "relationshipId" in edge.data &&
                                    !(
                                      "hierarchy" in edge.data &&
                                      edge.data.hierarchy
                                    )
                                      ? [edge.data.relationshipId]
                                      : [],
                                  ),
                          )
                        }
                      />
                    )}
                    {relationships
                      .filter(
                        (rel) =>
                          nodes.some(
                            (node) => node.id === rel.sourceElementId,
                          ) &&
                          nodes.some(
                            (node) => node.id === rel.targetElementId,
                          ) &&
                          getDiagramVisibleRelationshipTypes(
                            diagram.type,
                          ).includes(rel.type),
                      )
                      .map((rel) => (
                        <label
                          key={rel.id}
                          className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-muted"
                        >
                          <input
                            type="checkbox"
                            checked={
                              visibleRelationshipIds === null ||
                              visibleRelationshipIds.includes(rel.id)
                            }
                            onChange={(event) =>
                              toggleRelationshipVisibility(
                                rel.id,
                                event.target.checked,
                              )
                            }
                          />
                          <span className="truncate" title={rel.name}>
                            {rel.name || rel.type}
                          </span>
                        </label>
                      ))}
                    {!relationships.some(
                      (rel) =>
                        nodes.some((node) => node.id === rel.sourceElementId) &&
                        nodes.some((node) => node.id === rel.targetElementId),
                    ) && (
                      <p className="px-1 py-2 text-muted-foreground">
                        {isFa
                          ? "برای نمایش روابط، عناصر مرتبط را به نمودار اضافه کنید."
                          : "Add related elements to show relationships."}
                      </p>
                    )}
                  </div>
                </details>
              </Panel>
            )}
            <Background
              gap={20}
              size={1}
              variant={BackgroundVariant.Dots}
              className="[&>pattern]:stroke-border"
            />
            <MiniMap
              pannable
              zoomable
              position="bottom-right"
              nodeColor={getNodeColor}
              className="bg-card! border! border-border! rounded-lg overflow-hidden"
            />
            <Controls
              position="bottom-left"
              className="rounded-lg overflow-hidden border! border-border! [&>button]:bg-card! [&>button]:border-border! [&>button]:fill-foreground!"
            />
          </ReactFlow>
        </div>
      </ClassDiagramContextMenu>
      <ConnectionDialog
        open={!!pendingConnection}
        onConfirm={handleConfirm}
        onOpenChange={() => setPendingConnection(null)}
        allowedTypes={pendingConnection?.allowedTypes ?? []}
      />
      <HierarchyConnectionDialog
        open={!!pendingHierarchy}
        childName={pendingHierarchy?.childName ?? ""}
        parentName={pendingHierarchy?.parentName ?? ""}
        saving={updateElement.isPending}
        onConfirm={confirmHierarchy}
        onOpenChange={(open) => {
          if (!open) setPendingHierarchy(null);
        }}
      />
    </>
  );
}
