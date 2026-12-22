import {
  ElementType,
  type ElementTypeValue,
} from "../value-objects/element-type";
import { Layer, type LayerValue } from "../value-objects/layer";
import type { RelationshipTypeValue, TraceLinkTypeValue } from "./definitions";

// ─── Rule shapes ─────────────────────────────────────────────────────────────

export interface ConnectionRule {
  relationshipType: RelationshipTypeValue;
  allowedSources: ElementTypeValue[];
  allowedTargets: ElementTypeValue[];
  layer: Layer;
  descriptionFa: string;
}

export interface TraceRule {
  type: TraceLinkTypeValue;
  sourceTypes: ElementTypeValue[];
  sourceLayer: Layer;
  targetTypes: ElementTypeValue[];
  targetLayer: Layer;
  descriptionFa: string;
}

const ARCHITECTURE_PORT_RULES = [
  {
    layer: Layer.SA,
    output: "SystemFunctionOutputPort",
    input: "SystemFunctionInputPort",
    component: "SystemComponentPort",
    physical: "SystemLinkPort",
    contract: "SystemInterface",
    owners: ["System", "SystemComponent", "SystemActor"],
  },
  {
    layer: Layer.LA,
    output: "LogicalFunctionOutputPort",
    input: "LogicalFunctionInputPort",
    component: "LogicalComponentPort",
    physical: "LogicalLinkPort",
    contract: "LogicalInterface",
    owners: ["LogicalComponent", "LogicalActor"],
  },
  {
    layer: Layer.PA,
    output: "PhysicalFunctionOutputPort",
    input: "PhysicalFunctionInputPort",
    component: "PhysicalComponentPort",
    physical: "PhysicalLinkPort",
    contract: "PhysicalInterface",
    owners: [
      "PhysicalComponent",
      "PhysicalActor",
      "PhysicalNode",
      "PhysicalPart",
      "PhysicalNodePart",
      "PhysicalActorPart",
    ],
  },
] as const;

const portConnections = ARCHITECTURE_PORT_RULES.flatMap(
  ({
    layer,
    output,
    input,
    component,
    physical,
    contract,
    owners,
  }): ConnectionRule[] => [
    {
      layer,
      relationshipType: "FunctionalExchange",
      allowedSources: [output],
      allowedTargets: [input],
      descriptionFa: "تبادل از پورت خروجی به پورت ورودی تابع",
    },
    {
      layer,
      relationshipType: "ComponentExchange",
      allowedSources: [component],
      allowedTargets: [component],
      descriptionFa: "تبادل بین پورت‌های مؤلفه",
    },
    {
      layer,
      relationshipType: "PhysicalLink",
      allowedSources: [physical],
      allowedTargets: [physical],
      descriptionFa: "پیوند بین پورت‌های فیزیکی",
    },
    {
      layer,
      relationshipType: "PortAllocation",
      allowedSources: [component],
      allowedTargets: [output, input],
      descriptionFa: "تخصیص پورت تابع به پورت مؤلفه",
    },
    {
      layer,
      relationshipType: "PortAllocation",
      allowedSources: [physical],
      allowedTargets: [component],
      descriptionFa: "تخصیص پورت مؤلفه به پورت فیزیکی",
    },
    {
      layer,
      relationshipType: "ProvidedInterface",
      allowedSources: [...owners, component],
      allowedTargets: [contract],
      descriptionFa: "ارائه قرارداد رابط",
    },
    {
      layer,
      relationshipType: "RequiredInterface",
      allowedSources: [...owners, component],
      allowedTargets: [contract],
      descriptionFa: "مصرف قرارداد رابط",
    },
  ],
);

export function canOwnArchitecturePort(
  child: ElementTypeValue,
  parent: ElementTypeValue,
): boolean {
  for (const {
    output,
    input,
    component,
    physical,
    owners,
  } of ARCHITECTURE_PORT_RULES) {
    if (child === output || child === input) {
      return child.startsWith(parent) && parent.endsWith("Function");
    }
    if (child === component) return owners.some((owner) => owner === parent);
    if (child === physical) {
      return (
        owners.some((owner) => owner === parent) &&
        (physical !== "PhysicalLinkPort" ||
          (parent !== "PhysicalComponent" && parent !== "PhysicalPart"))
      );
    }
  }
  return child === "FunctionPort" && parent === "SystemFunction";
}

// ─── Connection rules (same layer) ───────────────────────────────────────────

const constraintConnections = [Layer.OA, Layer.SA, Layer.LA, Layer.PA].map(
  (layer): ConnectionRule => {
    const localTypes = ElementType.allForLayer(layer).map((type) => type.value);
    return {
      relationshipType: "ConstraintLink",
      layer,
      allowedSources: localTypes.filter((type) => type.endsWith("Constraint")),
      allowedTargets: localTypes.filter((type) => !type.endsWith("Constraint")),
      descriptionFa: "اتصال قید به عنصر معماری",
    };
  },
);

export const CONNECTION_RULES: ConnectionRule[] = [
  ...constraintConnections,
  {
    relationshipType: "Allocation",
    layer: Layer.OA,
    allowedSources: ["OperationalRole"],
    allowedTargets: ["OperationalActor", "OperationalEntity"],
    descriptionFa: "تخصیص نقش به موجودیت عملیاتی",
  },
  // ─── OA ────────────────────────────────────────────────────────────────────
  {
    relationshipType: "FunctionalExchange",
    layer: Layer.OA,
    allowedSources: ["OperationalActivity"],
    allowedTargets: ["OperationalActivity"],
    descriptionFa: "تبادل تابعی بین فعالیت‌های عملیاتی",
  },
  {
    relationshipType: "CommunicationMean",
    layer: Layer.OA,
    allowedSources: ["OperationalEntity"],
    allowedTargets: ["OperationalEntity", "OperationalActor"],
    descriptionFa: "وسیلهٔ ارتباط بین موجودیت‌های عملیاتی",
  },
  {
    relationshipType: "CommunicationMean",
    layer: Layer.OA,
    allowedSources: ["OperationalActor"],
    allowedTargets: ["OperationalEntity", "OperationalActor"],
    descriptionFa: "وسیلهٔ ارتباط بازیگر با موجودیت یا بازیگر عملیاتی",
  },
  {
    relationshipType: "OperationalExchange",
    layer: Layer.OA,
    allowedSources: ["OperationalActivity"],
    allowedTargets: ["OperationalActivity"],
    descriptionFa: "تبادل عملیاتی بین فعالیت‌های عملیاتی",
  },
  {
    relationshipType: "OperationalExchange",
    layer: Layer.OA,
    allowedSources: ["OperationalEntity"],
    allowedTargets: ["OperationalEntity", "OperationalActor"],
    descriptionFa: "تعامل / تبادل عملیاتی بین موجودیت‌ها و بازیگران عملیاتی",
  },
  {
    relationshipType: "OperationalExchange",
    layer: Layer.OA,
    allowedSources: ["OperationalActor"],
    allowedTargets: ["OperationalEntity"],
    descriptionFa: "تعامل / تبادل عملیاتی از بازیگر به موجودیت‌های عملیاتی",
  },
  {
    relationshipType: "InvolvementLink",
    layer: Layer.OA,
    allowedSources: [
      "OperationalEntity",
      "OperationalActor",
      "OperationalActivity",
      "Mission",
    ],
    allowedTargets: ["OperationalCapability"],
    descriptionFa:
      "پیوند مشارکت بین موجودیت/بازیگر/فعالیت/مأموریت و قابلیت عملیاتی",
  },
  {
    relationshipType: "Allocation",
    layer: Layer.OA,
    allowedSources: ["OperationalActivity"],
    allowedTargets: [
      "OperationalEntity",
      "OperationalActor",
      "OperationalRole",
    ],
    descriptionFa: "فعالیت عملیاتی به موجودیت/بازیگر عملیاتی تخصیص می‌یابد",
  },
  // ─── SA ────────────────────────────────────────────────────────────────────
  {
    relationshipType: "FunctionalExchange",
    layer: Layer.SA,
    allowedSources: ["SystemFunction"],
    allowedTargets: ["SystemFunction"],
    descriptionFa: "تبادل تابعی بین توابع سیستم",
  },
  {
    relationshipType: "SystemExchange",
    layer: Layer.SA,
    allowedSources: ["System"],
    allowedTargets: ["SystemActor"],
    descriptionFa: "تبادل سیستمی از سیستم به بازیگران خارجی",
  },
  {
    relationshipType: "SystemExchange",
    layer: Layer.SA,
    allowedSources: ["SystemActor"],
    allowedTargets: ["System"],
    descriptionFa: "تبادل سیستمی از بازیگران خارجی به سیستم",
  },
  {
    relationshipType: "ComponentExchange",
    layer: Layer.SA,
    allowedSources: ["System", "SystemComponent"],
    allowedTargets: ["System", "SystemComponent", "SystemActor"],
    descriptionFa: "تبادل مؤلفه بین سیستم و مؤلفه‌ها با بازیگران سیستم",
  },
  {
    relationshipType: "ComponentExchange",
    layer: Layer.SA,
    allowedSources: ["SystemActor"],
    allowedTargets: ["System", "SystemComponent", "SystemActor"],
    descriptionFa: "تبادل مؤلفه از بازیگر به سیستم، مؤلفه یا بازیگر سیستم",
  },
  {
    relationshipType: "InvolvementLink",
    layer: Layer.SA,
    allowedSources: [
      "System",
      "SystemComponent",
      "SystemActor",
      "SystemFunction",
    ],
    allowedTargets: ["SystemCapability"],
    descriptionFa: "پیوند مشارکت بین سیستم/مؤلفه/بازیگر/تابع و قابلیت سیستم",
  },
  {
    relationshipType: "InvolvementLink",
    layer: Layer.SA,
    allowedSources: ["System", "SystemComponent", "SystemActor"],
    allowedTargets: ["SystemMission"],
    descriptionFa: "مشارکت سیستم یا بازیگر در مأموریت سیستم",
  },
  // ─── Allocation (function → component, same layer) ─────────────────────────
  {
    relationshipType: "Allocation",
    layer: Layer.SA,
    allowedSources: ["SystemFunction"],
    allowedTargets: ["System", "SystemComponent", "SystemActor"],
    descriptionFa: "تابع سیستم به سیستم/مؤلفه/بازیگر سیستم تخصیص می‌یابد",
  },
  // ─── LA ────────────────────────────────────────────────────────────────────
  {
    relationshipType: "FunctionalExchange",
    layer: Layer.LA,
    allowedSources: ["LogicalFunction"],
    allowedTargets: ["LogicalFunction"],
    descriptionFa: "تبادل تابعی بین توابع منطقی",
  },
  {
    relationshipType: "LogicalExchange",
    layer: Layer.LA,
    allowedSources: ["LogicalFunction"],
    allowedTargets: ["LogicalFunction"],
    descriptionFa: "تبادل منطقی بین توابع منطقی",
  },
  {
    relationshipType: "ComponentExchange",
    layer: Layer.LA,
    allowedSources: ["LogicalComponent"],
    allowedTargets: ["LogicalComponent", "LogicalActor"],
    descriptionFa: "تبادل مؤلفه بین مؤلفه‌ها و بازیگران منطقی",
  },
  {
    relationshipType: "ComponentExchange",
    layer: Layer.LA,
    allowedSources: ["LogicalActor"],
    allowedTargets: ["LogicalComponent", "LogicalActor"],
    descriptionFa: "تبادل مؤلفه از بازیگر به مؤلفه یا بازیگر منطقی",
  },
  {
    relationshipType: "ProvidedInterface",
    layer: Layer.LA,
    allowedSources: ["LogicalComponent"],
    allowedTargets: ["LogicalComponent"],
    descriptionFa: "رابط ارائه‌شده توسط مؤلفه منطقی",
  },
  {
    relationshipType: "RequiredInterface",
    layer: Layer.LA,
    allowedSources: ["LogicalComponent"],
    allowedTargets: ["LogicalComponent"],
    descriptionFa: "رابط مورد نیاز مؤلفه منطقی",
  },
  {
    relationshipType: "Allocation",
    layer: Layer.LA,
    allowedSources: ["LogicalFunction"],
    allowedTargets: ["LogicalComponent", "LogicalActor"],
    descriptionFa: "تابع منطقی به مؤلفه/بازیگر منطقی تخصیص می‌یابد",
  },
  {
    relationshipType: "InvolvementLink",
    layer: Layer.LA,
    allowedSources: ["LogicalComponent", "LogicalActor", "LogicalFunction"],
    allowedTargets: ["LogicalCapability"],
    descriptionFa: "مشارکت اجزای منطقی در تحقق قابلیت",
  },
  // ─── PA ────────────────────────────────────────────────────────────────────
  {
    relationshipType: "FunctionalExchange",
    layer: Layer.PA,
    allowedSources: ["PhysicalFunction"],
    allowedTargets: ["PhysicalFunction"],
    descriptionFa: "تبادل تابعی بین توابع فیزیکی",
  },
  {
    relationshipType: "PhysicalExchange",
    layer: Layer.PA,
    allowedSources: ["PhysicalFunction"],
    allowedTargets: ["PhysicalFunction"],
    descriptionFa: "تبادل فیزیکی بین توابع فیزیکی",
  },
  {
    relationshipType: "ComponentExchange",
    layer: Layer.PA,
    allowedSources: ["PhysicalComponent"],
    allowedTargets: ["PhysicalComponent", "PhysicalActor"],
    descriptionFa: "تبادل مؤلفه بین مؤلفه‌ها و بازیگران فیزیکی",
  },
  {
    relationshipType: "ComponentExchange",
    layer: Layer.PA,
    allowedSources: ["PhysicalActor"],
    allowedTargets: ["PhysicalComponent", "PhysicalActor"],
    descriptionFa: "تبادل مؤلفه از بازیگر به مؤلفه یا بازیگر فیزیکی",
  },
  {
    relationshipType: "PhysicalLink",
    layer: Layer.PA,
    allowedSources: ["PhysicalNode"],
    allowedTargets: ["PhysicalNode"],
    descriptionFa: "پیوند فیزیکی فقط بین گره‌های فیزیکی",
  },
  {
    relationshipType: "DeploymentLink",
    layer: Layer.PA,
    allowedSources: [
      "PhysicalComponent",
      "PhysicalNode",
      "PhysicalPart",
      "PhysicalNodePart",
    ],
    allowedTargets: ["PhysicalNode", "PhysicalNodePart"],
    descriptionFa: "مؤلفه فیزیکی روی گره فیزیکی مستقر می‌شود",
  },
  {
    relationshipType: "Allocation",
    layer: Layer.PA,
    allowedSources: ["PhysicalFunction"],
    allowedTargets: ["PhysicalComponent", "PhysicalActor"],
    descriptionFa: "تابع فیزیکی به مؤلفه/بازیگر فیزیکی تخصیص می‌یابد",
  },
  ...portConnections,
  // ─── EPBS ──────────────────────────────────────────────────────────────────
  {
    relationshipType: "ProvidedInterface",
    layer: Layer.EPBS,
    allowedSources: ["ConfigurationItemInterface", "ConfigurationItem"],
    allowedTargets: ["ConfigurationItemInterface", "ConfigurationItem"],
    descriptionFa: "رابط ارائه‌شده توسط مورد پیکربندی",
  },
  {
    relationshipType: "RequiredInterface",
    layer: Layer.EPBS,
    allowedSources: ["ConfigurationItemInterface", "ConfigurationItem"],
    allowedTargets: ["ConfigurationItemInterface", "ConfigurationItem"],
    descriptionFa: "رابط مورد نیاز مورد پیکربندی",
  },
  {
    relationshipType: "Generalization",
    layer: Layer.EPBS,
    allowedSources: ["ConfigurationItem", "ConfigurationItemPart"],
    allowedTargets: ["ConfigurationItem", "ConfigurationItemPart"],
    descriptionFa: "تعمیم بین موارد پیکربندی",
  },
];

// ─── Trace rules (cross- and intra-layer) ────────────────────────────────────

export const TRACE_RULES: TraceRule[] = [
  // ─── SA realizes OA ────────────────────────────────────────────────────────
  {
    type: "Realization",
    sourceLayer: Layer.SA,
    sourceTypes: ["SystemFunction"],
    targetLayer: Layer.OA,
    targetTypes: ["OperationalActivity"],
    descriptionFa: "تابع سیستم، فعالیت عملیاتی را محقق می‌کند",
  },
  {
    type: "Realization",
    sourceLayer: Layer.SA,
    sourceTypes: ["SystemActor"],
    targetLayer: Layer.OA,
    targetTypes: ["OperationalEntity", "OperationalActor"],
    descriptionFa: "بازیگر سیستم، موجودیت عملیاتی را محقق می‌کند",
  },
  {
    type: "Realization",
    sourceLayer: Layer.SA,
    sourceTypes: ["SystemCapability"],
    targetLayer: Layer.OA,
    targetTypes: ["OperationalCapability"],
    descriptionFa: "قابلیت سیستم، قابلیت عملیاتی را محقق می‌کند",
  },
  // ─── LA realizes SA ────────────────────────────────────────────────────────
  {
    type: "Realization",
    sourceLayer: Layer.LA,
    sourceTypes: ["LogicalFunction"],
    targetLayer: Layer.SA,
    targetTypes: ["SystemFunction"],
    descriptionFa: "تابع منطقی، تابع سیستم را محقق می‌کند",
  },
  {
    type: "Realization",
    sourceLayer: Layer.LA,
    sourceTypes: ["LogicalComponent"],
    targetLayer: Layer.SA,
    targetTypes: ["SystemComponent"],
    descriptionFa: "مؤلفه منطقی، مؤلفه سیستم را محقق می‌کند",
  },
  {
    type: "Realization",
    sourceLayer: Layer.LA,
    sourceTypes: ["LogicalActor"],
    targetLayer: Layer.SA,
    targetTypes: ["SystemActor"],
    descriptionFa: "بازیگر منطقی، بازیگر سیستم را محقق می‌کند",
  },
  {
    type: "Realization",
    sourceLayer: Layer.LA,
    sourceTypes: ["LogicalCapability"],
    targetLayer: Layer.SA,
    targetTypes: ["SystemCapability"],
    descriptionFa: "تحقق قابلیت منطقی، قابلیت سیستم را محقق می‌کند",
  },
  // ─── PA realizes LA ────────────────────────────────────────────────────────
  {
    type: "Realization",
    sourceLayer: Layer.PA,
    sourceTypes: ["PhysicalComponent"],
    targetLayer: Layer.LA,
    targetTypes: ["LogicalComponent"],
    descriptionFa: "مؤلفه فیزیکی، مؤلفه منطقی را محقق می‌کند",
  },
  {
    type: "Realization",
    sourceLayer: Layer.PA,
    sourceTypes: ["PhysicalFunction"],
    targetLayer: Layer.LA,
    targetTypes: ["LogicalFunction"],
    descriptionFa: "تابع فیزیکی، تابع منطقی را محقق می‌کند",
  },
  {
    type: "Realization",
    sourceLayer: Layer.PA,
    sourceTypes: ["PhysicalActor"],
    targetLayer: Layer.LA,
    targetTypes: ["LogicalActor"],
    descriptionFa: "بازیگر فیزیکی، بازیگر منطقی را محقق می‌کند",
  },
  // ─── EPBS realizes PA ─────────────────────────────────────────────────────
  {
    type: "Realization",
    sourceLayer: Layer.EPBS,
    sourceTypes: ["ConfigurationItem"],
    targetLayer: Layer.PA,
    targetTypes: ["PhysicalComponent", "PhysicalActor"],
    descriptionFa: "مورد پیکربندی، مؤلفه فیزیکی یا بازیگر فیزیکی را محقق می‌کند",
  },
];

// ─── Derived views ───────────────────────────────────────────────────────────

/** Layers in which a relationship type can be created. */
export function connectionLayersFor(
  relationshipType: RelationshipTypeValue,
): LayerValue[] {
  const layers: LayerValue[] = [];
  for (const rule of CONNECTION_RULES) {
    if (
      rule.relationshipType === relationshipType &&
      !layers.includes(rule.layer.value)
    ) {
      layers.push(rule.layer.value);
    }
  }
  return layers;
}
