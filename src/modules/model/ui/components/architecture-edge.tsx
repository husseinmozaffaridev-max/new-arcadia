import { useQueryClient } from "@tanstack/react-query";
import {
  BaseEdge,
  type Edge,
  EdgeLabelRenderer,
  type EdgeProps,
  getBezierPath,
} from "@xyflow/react";
import { importedEdgePath } from "../helpers/imported-edge-path";
import { memo, useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { getElementRelationsKey } from "../clients/get-element-relations";
import { useUpdateRelationship } from "../clients/update-relationship";
import {
  getDisplayedRelationshipType,
  getEdgeVisual,
  getRelationshipTypeInfo,
} from "../helpers/relationship";
import { type RelationshipEdgeData, useCanvasStore } from "../stores/canvas";
import { useCanEditActiveLayer } from "../stores/workbench";

function ArrowMarker({ id, color }: { id: string; color: string }) {
  return (
    <marker
      id={id}
      viewBox="0 0 10 10"
      refX="10"
      refY="5"
      markerWidth="8"
      markerHeight="8"
      orient="auto-start-reverse"
    >
      <path d="M 0 0 L 10 5 L 0 10 z" fill={color} />
    </marker>
  );
}

function OpenArrowMarker({ id, color }: { id: string; color: string }) {
  return (
    <marker
      id={id}
      viewBox="0 0 10 10"
      refX="10"
      refY="5"
      markerWidth="8"
      markerHeight="8"
      orient="auto-start-reverse"
    >
      <path
        d="M 0 0 L 10 5 L 0 10"
        fill="none"
        stroke={color}
        strokeWidth="1.5"
      />
    </marker>
  );
}

function DiamondMarker({ id, color }: { id: string; color: string }) {
  return (
    <marker
      id={id}
      viewBox="0 0 12 12"
      refX="12"
      refY="6"
      markerWidth="10"
      markerHeight="10"
      orient="auto-start-reverse"
    >
      <path d="M 0 6 L 6 0 L 12 6 L 6 12 z" fill={color} />
    </marker>
  );
}

function getMarkerId(type: string, edgeId: string, position: "end" | "start") {
  return `${edgeId}-${type}-${position}`;
}

function ArchitectureEdgeComponent({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}: EdgeProps<Edge<RelationshipEdgeData>>) {
  const canEdit = useCanEditActiveLayer();
  const selectEdge = useCanvasStore((s) => s.selectEdge);
  const updateEdgeData = useCanvasStore((s) => s.updateEdgeData);
  const updateRelationship = useUpdateRelationship();
  const queryClient = useQueryClient();

  const [isEditingName, setIsEditingName] = useState(false);
  const [editName, setEditName] = useState(data?.name ?? "");
  const inputRef = useRef<HTMLInputElement>(null);

  const endpoints = {
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  };
  const [edgePath,labelX,labelY] = data?.capellaRoute ? importedEdgePath(data.capellaRoute,endpoints) : getBezierPath(endpoints);

  const displayType = data && getDisplayedRelationshipType(data);
  const spec =
    displayType && !data?.hierarchy
      ? getEdgeVisual(displayType, data?.relationshipType)
      : null;

  const edgeLabel = data?.hideLabel || data?.hierarchy
    ? ""
    : data?.name?.trim() ||
      (displayType ? getRelationshipTypeInfo(displayType).label : "");

  const handleDoubleClickLabel = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!canEdit || data?.hierarchy) return;
      setEditName(data?.name ?? edgeLabel);
      setIsEditingName(true);
      setTimeout(() => inputRef.current?.select(), 10);
    },
    [canEdit, data?.hierarchy, data?.name, edgeLabel],
  );

  const handleSaveName = useCallback(() => {
    const trimmed = editName.trim();
    if (trimmed && data && trimmed !== data.name) {
      updateRelationship.mutate(
        {
          id,
          modelId: data.modelId,
          name: trimmed,
        },
        {
          onSuccess: ({ data: updated }) => {
            updateEdgeData(id, { name: updated.name });
            queryClient.invalidateQueries({
              queryKey: getElementRelationsKey(source),
            });
            queryClient.invalidateQueries({
              queryKey: getElementRelationsKey(target),
            });
          },
          onError: ({ message }) => {
            toast.error(message || "Failed to rename relationship");
          },
        },
      );
    }
    setIsEditingName(false);
  }, [
    editName,
    data,
    id,
    source,
    target,
    updateRelationship,
    updateEdgeData,
    queryClient,
  ]);

  const strokeColor = spec?.strokeColor ?? "#94a3b8";
  const strokeWidth = selected
    ? (spec?.strokeWidth ?? 1.5) + 1
    : (spec?.strokeWidth ?? 1.5);
  const strokeDash = spec?.strokeDash ?? "0";
  const arrowEnd = data?.hierarchyArrow
    ? "open-arrow"
    : (spec?.arrowEnd ?? "none");

  const endMarkerId =
    arrowEnd !== "none" ? getMarkerId(arrowEnd, id, "end") : undefined;

  return (
    <>
      <svg
        aria-hidden="true"
        style={{ position: "absolute", width: 0, height: 0 }}
      >
        <defs>
          {arrowEnd === "arrow" && endMarkerId && (
            <ArrowMarker id={endMarkerId} color={strokeColor} />
          )}
          {arrowEnd === "open-arrow" && endMarkerId && (
            <OpenArrowMarker id={endMarkerId} color={strokeColor} />
          )}
          {arrowEnd === "diamond" && endMarkerId && (
            <DiamondMarker id={endMarkerId} color={strokeColor} />
          )}
        </defs>
      </svg>

      <BaseEdge
        id={id}
        path={edgePath}
        interactionWidth={20}
        style={{
          stroke: strokeColor,
          strokeWidth,
          strokeDasharray: strokeDash === "none" ? undefined : strokeDash,
        }}
        markerEnd={endMarkerId ? `url(#${endMarkerId})` : undefined}
      />

      {edgeLabel && (
        <EdgeLabelRenderer>
          <div
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            }}
            className="absolute pointer-events-auto nodrag nopan"
          >
            {isEditingName ? (
              <input
                ref={inputRef}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                onBlur={handleSaveName}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSaveName();
                  if (e.key === "Escape") setIsEditingName(false);
                }}
                onClick={(e) => e.stopPropagation()}
                className="min-w-20 rounded px-1.5 py-0.5 text-center text-[10px] font-medium outline-none"
                style={{
                  backgroundColor: "hsl(var(--background))",
                  color: strokeColor,
                  border: `1.5px solid ${strokeColor}`,
                }}
              />
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  selectEdge(id);
                }}
                onDoubleClick={handleDoubleClickLabel}
                className="cursor-pointer rounded px-1 py-0.5 text-[10px] font-medium"
                style={{
                  backgroundColor: "hsl(var(--background))",
                  color: strokeColor,
                  border: `1px solid ${strokeColor}`,
                }}
                title={
                  canEdit && !data?.hierarchy
                    ? "Click to select, double-click to rename"
                    : undefined
                }
              >
                {edgeLabel}
              </button>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const ArchitectureEdge = memo(ArchitectureEdgeComponent);
