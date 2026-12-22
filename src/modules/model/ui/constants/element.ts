import { ElementType } from "../../domain/value-objects/element-type";
import type {
  ElementTypeInfo,
  ElementTypeValue,
  ElementVisualSpec,
} from "../types/element";
import type { LayerValue } from "../types/layer";

/**
 * Element type metadata derived from the domain `ElementType` value object.
 * EPBS types are excluded — the layer is legacy-only and never offered.
 */
export const ELEMENT_TYPES: ElementTypeInfo[] = ElementType.all()
  .filter((type) => type.layer.value !== "EPBS")
  .map((type) => ({
    value: type.value,
    label: type.label,
    labelFa: type.labelFa,
    layer: type.layer.value,
    category: type.category,
  }));

const PORT_VISUAL: ElementVisualSpec = {
  shape: "rectangle",
  fillColor: "#E5E7EB",
  fillColorDark: "#374151",
  strokeColor: "#9CA3AF",
};

const INTERFACE_VISUAL: ElementVisualSpec = {
  shape: "rounded-rectangle",
  fillColor: "#DBEAFE",
  fillColorDark: "#1E3A5F",
  strokeColor: "#60A5FA",
};

export const ELEMENT_VISUAL: Record<ElementTypeValue, ElementVisualSpec> = {
  SystemExchangeCategory: INTERFACE_VISUAL,
  PhysicalControlNode: INTERFACE_VISUAL,
  PhysicalPath: INTERFACE_VISUAL,
  PhysicalReferenceElement: INTERFACE_VISUAL,

  LogicalReferenceElement: INTERFACE_VISUAL,

  SystemReferenceElement: INTERFACE_VISUAL,

  OperationalReferenceElement: INTERFACE_VISUAL,

  PhysicalConstraint: INTERFACE_VISUAL,
  PhysicalMode: INTERFACE_VISUAL,
  PhysicalState: INTERFACE_VISUAL,

  LogicalConstraint: INTERFACE_VISUAL,
  LogicalMode: INTERFACE_VISUAL,
  LogicalState: INTERFACE_VISUAL,

  SystemConstraint: INTERFACE_VISUAL,
  SystemMode: INTERFACE_VISUAL,
  SystemState: INTERFACE_VISUAL,

  OperationalConstraint: INTERFACE_VISUAL,
  OperationalMode: INTERFACE_VISUAL,
  OperationalState: INTERFACE_VISUAL,

  SystemFunctionInputPort: PORT_VISUAL,
  SystemFunctionOutputPort: PORT_VISUAL,
  SystemComponentPort: PORT_VISUAL,
  SystemLinkPort: PORT_VISUAL,
  SystemInterface: INTERFACE_VISUAL,
  SystemFunctionalChain: INTERFACE_VISUAL,
  SystemExchangeItem: INTERFACE_VISUAL,
  LogicalFunctionInputPort: PORT_VISUAL,
  LogicalFunctionOutputPort: PORT_VISUAL,
  LogicalComponentPort: PORT_VISUAL,
  LogicalLinkPort: PORT_VISUAL,
  LogicalInterface: INTERFACE_VISUAL,
  LogicalFunctionalChain: INTERFACE_VISUAL,
  LogicalExchangeItem: INTERFACE_VISUAL,
  PhysicalFunctionInputPort: PORT_VISUAL,
  PhysicalFunctionOutputPort: PORT_VISUAL,
  PhysicalComponentPort: PORT_VISUAL,
  PhysicalLinkPort: PORT_VISUAL,
  PhysicalInterface: INTERFACE_VISUAL,
  PhysicalFunctionalChain: INTERFACE_VISUAL,
  PhysicalExchangeItem: INTERFACE_VISUAL,
  OperationalRole: {
    shape: "rounded-rectangle",
    fillColor: "#E0F2FE",
    fillColorDark: "#164E63",
    strokeColor: "#0EA5E9",
  },
  // ─── OA ───────────────────────────────────────────────────────────────────
  Mission: {
    // ← NEW
    shape: "ellipse",
    fillColor: "#D5F5E3",
    fillColorDark: "#0d2b1a",
    strokeColor: "#1D8348",
  },
  OperationalEntity: {
    shape: "rounded-rectangle",
    fillColor: "#AED6F1",
    fillColorDark: "#1a3a52",
    strokeColor: "#2E86C1",
  },
  OperationalActor: {
    shape: "rounded-rectangle",
    fillColor: "#D5D8DC",
    fillColorDark: "#2d3436",
    strokeColor: "#717D7E",
  },
  OperationalActivity: {
    shape: "rectangle",
    fillColor: "#F9E79F",
    fillColorDark: "#3d3200",
    strokeColor: "#D4AC0D",
  },
  OperationalCapability: {
    shape: "ellipse",
    fillColor: "#A9DFBF",
    fillColorDark: "#1a3d2b",
    strokeColor: "#1E8449",
  },
  OperationalProcess: {
    shape: "rounded-rectangle",
    fillColor: "#D7BDE2",
    fillColorDark: "#2d1a3d",
    strokeColor: "#7D3C98",
  },
  // ─── SA ───────────────────────────────────────────────────────────────────
  System: {
    shape: "rounded-rectangle",
    fillColor: "#AED6F1",
    fillColorDark: "#1a3a52",
    strokeColor: "#1A5276",
  },
  SystemActor: {
    shape: "rounded-rectangle",
    fillColor: "#D5D8DC",
    fillColorDark: "#2d3436",
    strokeColor: "#717D7E",
  },
  SystemMission: {
    shape: "ellipse",
    fillColor: "#D5F5E3",
    fillColorDark: "#0d2b1a",
    strokeColor: "#1D8348",
  },
  SystemFunction: {
    shape: "rectangle",
    fillColor: "#FAD7A0",
    fillColorDark: "#3d2800",
    strokeColor: "#CA6F1E",
  },
  SystemCapability: {
    shape: "ellipse",
    fillColor: "#A9DFBF",
    fillColorDark: "#1a3d2b",
    strokeColor: "#1D8348",
  },
  SystemComponent: {
    shape: "rounded-rectangle",
    fillColor: "#85C1E9",
    fillColorDark: "#0d2d47",
    strokeColor: "#1A5276",
  },
  FunctionPort: {
    // ← NEW
    shape: "rectangle",
    fillColor: "#FDEBD0",
    fillColorDark: "#3d1a00",
    strokeColor: "#E67E22",
  },
  // ─── LA ───────────────────────────────────────────────────────────────────
  LogicalComponent: {
    shape: "rounded-rectangle",
    fillColor: "#A9DFBF",
    fillColorDark: "#1a3d2b",
    strokeColor: "#1E8449",
  },
  LogicalActor: {
    shape: "rounded-rectangle",
    fillColor: "#D5D8DC",
    fillColorDark: "#2d3436",
    strokeColor: "#717D7E",
  },
  LogicalFunction: {
    shape: "rectangle",
    fillColor: "#F9E79F",
    fillColorDark: "#3d3200",
    strokeColor: "#D4AC0D",
  },
  LogicalCapability: {
    shape: "ellipse",
    fillColor: "#A9DFBF",
    fillColorDark: "#1a3d2b",
    strokeColor: "#1E8449",
  },
  // ─── PA ───────────────────────────────────────────────────────────────────
  PhysicalNodePart: INTERFACE_VISUAL,
  PhysicalActorPart: INTERFACE_VISUAL,
  PhysicalPart: {
    shape: "rectangle",
    fillColor: "#EDE9FE",
    fillColorDark: "#4C1D95",
    strokeColor: "#8B5CF6",
  },
  PhysicalComponent: {
    shape: "rectangle",
    fillColor: "#D2B4DE",
    fillColorDark: "#2d1a3d",
    strokeColor: "#6C3483",
  },
  PhysicalNode: {
    shape: "rectangle",
    fillColor: "#AEB6BF",
    fillColorDark: "#1a1f24",
    strokeColor: "#2C3E50",
  },
  PhysicalFunction: {
    shape: "rectangle",
    fillColor: "#FAD7A0",
    fillColorDark: "#3d2800",
    strokeColor: "#CA6F1E",
  },
  PhysicalActor: {
    shape: "rounded-rectangle",
    fillColor: "#D5D8DC",
    fillColorDark: "#2d3436",
    strokeColor: "#717D7E",
  },
  // ─── EPBS (legacy rendering only — not offered in UI) ────────────────────
  EPBSArchitecture: {
    shape: "rounded-rectangle",
    fillColor: "#FADBD8",
    fillColorDark: "#3d1a1a",
    strokeColor: "#E74C3C",
  },
  ConfigurationItem: {
    shape: "rounded-rectangle",
    fillColor: "#FADBD8",
    fillColorDark: "#3d1a1a",
    strokeColor: "#E74C3C",
  },
  ConfigurationItemPart: {
    shape: "rounded-rectangle",
    fillColor: "#FDEBD0",
    fillColorDark: "#3d2a00",
    strokeColor: "#E67E22",
  },
  ConfigurationItemInterface: {
    shape: "rounded-rectangle",
    fillColor: "#D6EAF8",
    fillColorDark: "#1a3a52",
    strokeColor: "#2E86C1",
  },
};

export const ELEMENTS_BY_LAYER: Record<LayerValue, ElementTypeValue[]> =
  Object.fromEntries(
    (["OA", "SA", "LA", "PA", "EPBS"] as LayerValue[]).map((layer) => [
      layer,
      layer === "EPBS"
        ? []
        : ELEMENT_TYPES.filter((t) => t.layer === layer).map((t) => t.value),
    ]),
  ) as Record<LayerValue, ElementTypeValue[]>;
