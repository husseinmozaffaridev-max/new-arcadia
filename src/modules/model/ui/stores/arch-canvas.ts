import type { Node } from "@xyflow/react";
import type { ControlKind } from "../../domain/policies/chain-graph";
import type { ElementTypeValue } from "../types/element";
import type { RelationshipTypeValue } from "../types/relationship";

export type ElementNodeData = {
  name: string;
  modelId: string;
  elementId: string;
  description?: string;
  elementType: ElementTypeValue;
  controlKind?: ControlKind;
  status: "DRAFT" | "VALIDATED" | "DEPRECATED";
  parentId?: string | null;
  deploymentOccurrenceId?: string;
};

export type RelationshipEdgeData = {
  hideLabel?: boolean;
  hierarchy?: boolean;
  hierarchyArrow?: boolean;
  capellaType?: string;
  capellaRoute?: import("../helpers/imported-edge-path").SavedRoute;
  name: string;
  modelId: string;
  relationshipId: string;
  description: string;
  relationshipType: RelationshipTypeValue;
};

export type ArchCanvasNode = Node<ElementNodeData>;
