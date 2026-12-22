import { ValueObject } from "@/modules/shared/domain/value-object";
import { Layer } from "./layer";

// ─── Type unions per layer ────────────────────────────────────────────────────

type OAElementValue =
  | "Mission"
  | "OperationalEntity"
  | "OperationalActor"
  | "OperationalActivity"
  | "OperationalCapability"
  | "OperationalProcess"
  | "OperationalRole"
  | "OperationalConstraint"
  | "OperationalMode"
  | "OperationalState"
  | "OperationalReferenceElement";

type SAElementValue =
  | "System"
  | "SystemActor"
  | "SystemMission"
  | "SystemFunction"
  | "SystemCapability"
  | "SystemFunctionInputPort"
  | "SystemFunctionOutputPort"
  | "SystemComponentPort"
  | "SystemLinkPort"
  | "SystemInterface"
  | "SystemComponent"
  | "FunctionPort"
  | "SystemFunctionalChain"
  | "SystemExchangeItem"
  | "SystemConstraint"
  | "SystemMode"
  | "SystemState"
  | "SystemExchangeCategory"
  | "SystemReferenceElement";

type LAElementValue =
  | "LogicalComponent"
  | "LogicalActor"
  | "LogicalFunction"
  | "LogicalCapability"
  | "LogicalFunctionInputPort"
  | "LogicalFunctionOutputPort"
  | "LogicalComponentPort"
  | "LogicalLinkPort"
  | "LogicalInterface"
  | "LogicalFunctionalChain"
  | "LogicalExchangeItem"
  | "LogicalConstraint"
  | "LogicalMode"
  | "LogicalState"
  | "LogicalReferenceElement";

type PAElementValue =
  | "PhysicalPart"
  | "PhysicalNodePart"
  | "PhysicalActorPart"
  | "PhysicalComponent"
  | "PhysicalNode"
  | "PhysicalFunction"
  | "PhysicalActor"
  | "PhysicalFunctionInputPort"
  | "PhysicalFunctionOutputPort"
  | "PhysicalComponentPort"
  | "PhysicalLinkPort"
  | "PhysicalInterface"
  | "PhysicalFunctionalChain"
  | "PhysicalExchangeItem"
  | "PhysicalConstraint"
  | "PhysicalMode"
  | "PhysicalState"
  | "PhysicalControlNode"
  | "PhysicalPath"
  | "PhysicalReferenceElement";

type EPBSElementValue =
  | "EPBSArchitecture"
  | "ConfigurationItem"
  | "ConfigurationItemPart"
  | "ConfigurationItemInterface";

export type ElementTypeValue =
  | OAElementValue
  | SAElementValue
  | LAElementValue
  | PAElementValue
  | EPBSElementValue;

// ─── META ─────────────────────────────────────────────────────────────────────

export type ElementTypeCategory =
  | "mission"
  | "actor"
  | "entity"
  | "system"
  | "component"
  | "function"
  | "capability"
  | "process"
  | "port"
  | "interface"
  | "node"
  | "configuration-item"
  | "architecture";

interface ElementTypeMeta {
  label: string;
  labelFa: string;
  layer: Layer;
  category: ElementTypeCategory;
}

const META: Record<ElementTypeValue, ElementTypeMeta> = {
  SystemExchangeCategory: { label: "Exchange Category", labelFa: "دستهٔ تبادل", layer: Layer.SA, category: "process" },
  PhysicalControlNode: { label: "Control Node", labelFa: "گره کنترل", layer: Layer.PA, category: "process" },
  PhysicalPath: { label: "Physical Path", labelFa: "مسیر فیزیکی", layer: Layer.PA, category: "process" },
  PhysicalReferenceElement: { label: "Capella reference", labelFa: "مرجع کپلا", layer: Layer.PA, category: "process" },

  LogicalReferenceElement: { label: "Capella reference", labelFa: "مرجع کپلا", layer: Layer.LA, category: "process" },

  SystemReferenceElement: { label: "Capella reference", labelFa: "مرجع کپلا", layer: Layer.SA, category: "process" },

  OperationalReferenceElement: { label: "Capella reference", labelFa: "مرجع کپلا", layer: Layer.OA, category: "process" },

  PhysicalConstraint: {
    label: "Constraint",
    labelFa: "قید",
    layer: Layer.PA,
    category: "process",
  },
  PhysicalMode: {
    label: "Mode",
    labelFa: "حالت کاری",
    layer: Layer.PA,
    category: "process",
  },
  PhysicalState: {
    label: "State",
    labelFa: "وضعیت",
    layer: Layer.PA,
    category: "process",
  },

  LogicalConstraint: {
    label: "Constraint",
    labelFa: "قید",
    layer: Layer.LA,
    category: "process",
  },
  LogicalMode: {
    label: "Mode",
    labelFa: "حالت کاری",
    layer: Layer.LA,
    category: "process",
  },
  LogicalState: {
    label: "State",
    labelFa: "وضعیت",
    layer: Layer.LA,
    category: "process",
  },

  SystemConstraint: {
    label: "Constraint",
    labelFa: "قید",
    layer: Layer.SA,
    category: "process",
  },
  SystemMode: {
    label: "Mode",
    labelFa: "حالت کاری",
    layer: Layer.SA,
    category: "process",
  },
  SystemState: {
    label: "State",
    labelFa: "وضعیت",
    layer: Layer.SA,
    category: "process",
  },

  OperationalConstraint: {
    label: "Constraint",
    labelFa: "قید",
    layer: Layer.OA,
    category: "process",
  },
  OperationalMode: {
    label: "Mode",
    labelFa: "حالت کاری",
    layer: Layer.OA,
    category: "process",
  },
  OperationalState: {
    label: "State",
    labelFa: "وضعیت",
    layer: Layer.OA,
    category: "process",
  },

  SystemExchangeItem: {
    label: "Exchange Item",
    labelFa: "آیتم تبادل",
    layer: Layer.SA,
    category: "process",
  },
  SystemFunctionalChain: {
    label: "Functional Chain",
    labelFa: "زنجیره عملکردی",
    layer: Layer.SA,
    category: "process",
  },
  SystemInterface: {
    label: "Interface",
    labelFa: "رابط",
    layer: Layer.SA,
    category: "interface",
  },
  SystemLinkPort: {
    label: "Physical Port",
    labelFa: "پورت فیزیکی",
    layer: Layer.SA,
    category: "port",
  },
  SystemComponentPort: {
    label: "Component Port",
    labelFa: "پورت مؤلفه",
    layer: Layer.SA,
    category: "port",
  },
  SystemFunctionOutputPort: {
    label: "Function Output Port",
    labelFa: "پورت خروجی تابع",
    layer: Layer.SA,
    category: "port",
  },
  SystemFunctionInputPort: {
    label: "Function Input Port",
    labelFa: "پورت ورودی تابع",
    layer: Layer.SA,
    category: "port",
  },
  // OA
  Mission: {
    label: "Mission",
    labelFa: "مأموریت",
    layer: Layer.OA,
    category: "mission",
  },
  OperationalEntity: {
    label: "Operational Entity",
    labelFa: "موجودیت عملیاتی",
    layer: Layer.OA,
    category: "entity",
  },
  OperationalActor: {
    label: "Operational Actor",
    labelFa: "بازیگر عملیاتی",
    layer: Layer.OA,
    category: "actor",
  },
  OperationalActivity: {
    label: "Operational Activity",
    labelFa: "فعالیت عملیاتی",
    layer: Layer.OA,
    category: "function",
  },
  OperationalCapability: {
    label: "Operational Capability",
    labelFa: "قابلیت عملیاتی",
    layer: Layer.OA,
    category: "capability",
  },
  OperationalRole: {
    label: "Operational Role",
    labelFa: "نقش عملیاتی",
    layer: Layer.OA,
    category: "entity",
  },
  OperationalProcess: {
    label: "Operational Process",
    labelFa: "فرایند عملیاتی",
    layer: Layer.OA,
    category: "process",
  },
  // SA
  System: {
    label: "System",
    labelFa: "سیستم",
    layer: Layer.SA,
    category: "system",
  },
  SystemActor: {
    label: "System Actor",
    labelFa: "بازیگر سیستم",
    layer: Layer.SA,
    category: "actor",
  },
  SystemMission: {
    label: "System Mission",
    labelFa: "مأموریت سیستم",
    layer: Layer.SA,
    category: "mission",
  },
  SystemFunction: {
    label: "System Function",
    labelFa: "تابع سیستم",
    layer: Layer.SA,
    category: "function",
  },
  SystemCapability: {
    label: "System Capability",
    labelFa: "قابلیت سیستم",
    layer: Layer.SA,
    category: "capability",
  },
  SystemComponent: {
    label: "System Component",
    labelFa: "مؤلفه سیستم",
    layer: Layer.SA,
    category: "component",
  },
  FunctionPort: {
    label: "Function Port",
    labelFa: "پورت تابع",
    layer: Layer.SA,
    category: "port",
  },
  LogicalExchangeItem: {
    label: "Exchange Item",
    labelFa: "آیتم تبادل",
    layer: Layer.LA,
    category: "process",
  },
  LogicalFunctionalChain: {
    label: "Functional Chain",
    labelFa: "زنجیره عملکردی",
    layer: Layer.LA,
    category: "process",
  },
  LogicalInterface: {
    label: "Interface",
    labelFa: "رابط",
    layer: Layer.LA,
    category: "interface",
  },
  LogicalLinkPort: {
    label: "Physical Port",
    labelFa: "پورت فیزیکی",
    layer: Layer.LA,
    category: "port",
  },
  LogicalComponentPort: {
    label: "Component Port",
    labelFa: "پورت مؤلفه",
    layer: Layer.LA,
    category: "port",
  },
  LogicalFunctionOutputPort: {
    label: "Function Output Port",
    labelFa: "پورت خروجی تابع",
    layer: Layer.LA,
    category: "port",
  },
  LogicalFunctionInputPort: {
    label: "Function Input Port",
    labelFa: "پورت ورودی تابع",
    layer: Layer.LA,
    category: "port",
  },
  // LA
  LogicalComponent: {
    label: "Logical Component",
    labelFa: "مؤلفه منطقی",
    layer: Layer.LA,
    category: "component",
  },
  LogicalActor: {
    label: "Logical Actor",
    labelFa: "بازیگر منطقی",
    layer: Layer.LA,
    category: "actor",
  },
  LogicalFunction: {
    label: "Logical Function",
    labelFa: "تابع منطقی",
    layer: Layer.LA,
    category: "function",
  },
  LogicalCapability: {
    label: "Logical Capability Realization",
    labelFa: "تحقق قابلیت منطقی",
    layer: Layer.LA,
    category: "capability",
  },
  PhysicalExchangeItem: {
    label: "Exchange Item",
    labelFa: "آیتم تبادل",
    layer: Layer.PA,
    category: "process",
  },
  PhysicalFunctionalChain: {
    label: "Functional Chain",
    labelFa: "زنجیره عملکردی",
    layer: Layer.PA,
    category: "process",
  },
  PhysicalInterface: {
    label: "Interface",
    labelFa: "رابط",
    layer: Layer.PA,
    category: "interface",
  },
  PhysicalLinkPort: {
    label: "Physical Port",
    labelFa: "پورت فیزیکی",
    layer: Layer.PA,
    category: "port",
  },
  PhysicalComponentPort: {
    label: "Component Port",
    labelFa: "پورت مؤلفه",
    layer: Layer.PA,
    category: "port",
  },
  PhysicalFunctionOutputPort: {
    label: "Function Output Port",
    labelFa: "پورت خروجی تابع",
    layer: Layer.PA,
    category: "port",
  },
  PhysicalFunctionInputPort: {
    label: "Function Input Port",
    labelFa: "پورت ورودی تابع",
    layer: Layer.PA,
    category: "port",
  },
  // PA
  PhysicalNodePart: {
    label: "Node Part",
    labelFa: "نمونه گره",
    layer: Layer.PA,
    category: "node",
  },
  PhysicalActorPart: {
    label: "Actor Part",
    labelFa: "نمونه بازیگر",
    layer: Layer.PA,
    category: "actor",
  },
  PhysicalPart: {
    label: "Behavior Part",
    labelFa: "نمونه مؤلفه رفتاری",
    layer: Layer.PA,
    category: "component",
  },
  PhysicalComponent: {
    label: "Physical Component",
    labelFa: "مؤلفه فیزیکی",
    layer: Layer.PA,
    category: "component",
  },
  PhysicalNode: {
    label: "Physical Node",
    labelFa: "گره فیزیکی",
    layer: Layer.PA,
    category: "node",
  },
  PhysicalFunction: {
    label: "Physical Function",
    labelFa: "تابع فیزیکی",
    layer: Layer.PA,
    category: "function",
  },
  PhysicalActor: {
    label: "Physical Actor",
    labelFa: "بازیگر فیزیکی",
    layer: Layer.PA,
    category: "actor",
  },
  // EPBS
  EPBSArchitecture: {
    label: "EPBS Architecture",
    labelFa: "معماری محصول نهایی",
    layer: Layer.EPBS,
    category: "architecture",
  },
  ConfigurationItem: {
    label: "Configuration Item",
    labelFa: "مورد پیکربندی",
    layer: Layer.EPBS,
    category: "configuration-item",
  },
  ConfigurationItemPart: {
    label: "Configuration Item Part",
    labelFa: "بخش مورد پیکربندی",
    layer: Layer.EPBS,
    category: "configuration-item",
  },
  ConfigurationItemInterface: {
    label: "Configuration Item Interface",
    labelFa: "رابط مورد پیکربندی",
    layer: Layer.EPBS,
    category: "configuration-item",
  },
};

const LAYER_MAP: Record<ElementTypeValue, Layer> = Object.fromEntries(
  (Object.keys(META) as ElementTypeValue[]).map((k) => [k, META[k].layer]),
) as Record<ElementTypeValue, Layer>;

const ALL_VALUES = Object.keys(META) as ElementTypeValue[];

// ─── Value Object ─────────────────────────────────────────────────────────────

interface ElementTypeProps {
  value: ElementTypeValue;
}

export class ElementType extends ValueObject<ElementTypeProps> {
  protected validate(props: ElementTypeProps): void {
    if (!ALL_VALUES.includes(props.value))
      throw new Error(`Element type is invalid: ${props.value}`);
  }

  static from(value: string): ElementType {
    if (!ALL_VALUES.includes(value as ElementTypeValue))
      throw new Error(`Element type is invalid: ${value}`);
    return new ElementType({ value: value as ElementTypeValue });
  }

  static allForLayer(layer: Layer): ElementType[] {
    return ALL_VALUES.filter((v) => LAYER_MAP[v].equals(layer)).map(
      (v) => new ElementType({ value: v }),
    );
  }

  static all(): ElementType[] {
    return ALL_VALUES.map((v) => new ElementType({ value: v }));
  }

  static tryFrom(value: string): ElementType | null {
    return ALL_VALUES.includes(value as ElementTypeValue)
      ? new ElementType({ value: value as ElementTypeValue })
      : null;
  }

  get value(): ElementTypeValue {
    return this.props.value;
  }
  get layer(): Layer {
    return LAYER_MAP[this.props.value];
  }
  get label(): string {
    return META[this.props.value].label;
  }
  get labelFa(): string {
    return META[this.props.value].labelFa;
  }
  get category(): ElementTypeCategory {
    return META[this.props.value].category;
  }

  isMission(): boolean {
    return this.category === "mission";
  }
  isActor(): boolean {
    return this.category === "actor";
  }
  isEntity(): boolean {
    return this.category === "entity";
  }
  isSystem(): boolean {
    return this.category === "system";
  }
  isComponent(): boolean {
    return this.category === "component";
  }
  isFunction(): boolean {
    return this.category === "function";
  }
  isCapability(): boolean {
    return this.category === "capability";
  }
  isProcess(): boolean {
    return this.category === "process";
  }
  isPort(): boolean {
    return this.category === "port";
  }
  isNode(): boolean {
    return this.category === "node";
  }
  isEpbsArchitecture(): boolean {
    return this.category === "architecture";
  }
  isConfigurationItem(): boolean {
    return this.props.value === "ConfigurationItem";
  }
  isConfigurationItemPart(): boolean {
    return this.props.value === "ConfigurationItemPart";
  }
  isConfigurationItemInterface(): boolean {
    return this.props.value === "ConfigurationItemInterface";
  }

  toString(): string {
    return this.props.value;
  }
}
