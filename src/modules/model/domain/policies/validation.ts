import { canOwnArchitecturePort, TRACE_RULES } from "../relationships/rules";
import { ElementType } from "../value-objects/element-type";
import { Layer, type LayerValue } from "../value-objects/layer";
import { RelationshipType } from "../value-objects/relationship-type";
import { resolveChainGraph } from "./chain-graph";
import { ConnectionPolicy } from "./connection";
import { resolveExchangePath } from "./exchange-path";
import { checkName } from "./naming";

export type ValidationSeverity = "error" | "warning" | "info";

export type ValidationIssue = {
  id: string;
  severity: ValidationSeverity;
  rule: string;
  message: string;
  elementId?: string;
  elementName?: string;
  elementType?: string;
  relationshipId?: string;
  layer?: LayerValue;
};

type ValidationContext = {
  elements: Array<{
    id: string;
    modelId: string;
    layer: string;
    type: string;
    name: string;
    parentId: string | null;
    status: string;
    properties?: Record<string, unknown>;
  }>;
  traceLinks: Array<{
    id: string;
    sourceElementId: string;
    targetElementId: string;
    sourceLayer: string;
    targetLayer: string;
    type: string;
  }>;
  relationships: Array<{
    id: string;
    sourceElementId: string;
    targetElementId: string;
    type: string;
    properties?: Record<string, unknown>;
  }>;
};

/**
 * ValidationPolicy
 *
 * Runs structural validation rules against a model's elements, trace links,
 * and relationships. Returns a list of issues categorized by severity.
 */
export class ValidationPolicy {
  static validate(ctx: ValidationContext): ValidationIssue[] {
    const issues: ValidationIssue[] = [];
    let issueCounter = 0;

    const nextId = () => `val-${++issueCounter}`;

    const elementsByLayer = new Map<string, typeof ctx.elements>();
    for (const el of ctx.elements) {
      const arr = elementsByLayer.get(el.layer) ?? [];
      arr.push(el);
      elementsByLayer.set(el.layer, arr);
    }

    // ── Rule 1: Orphan elements (no relationships AND no trace links) ─────
    const elementsWithRels = new Set<string>();
    for (const r of ctx.relationships) {
      elementsWithRels.add(r.sourceElementId);
      elementsWithRels.add(r.targetElementId);
    }
    for (const t of ctx.traceLinks) {
      elementsWithRels.add(t.sourceElementId);
      elementsWithRels.add(t.targetElementId);
    }

    for (const el of ctx.elements) {
      if (el.parentId) elementsWithRels.add(el.parentId);
    }
    for (const el of ctx.elements) {
      if (!elementsWithRels.has(el.id) && el.parentId === null) {
        issues.push({
          id: nextId(),
          severity: "warning",
          rule: "orphan-element",
          message: `No relationships, trace links, or child decomposition`,
          elementId: el.id,
          elementName: el.name,
          elementType: el.type,
          layer: el.layer as LayerValue,
        });
      }
    }

    // ── Rule 2: Elements with empty names ──────────────────────────────────
    for (const el of ctx.elements) {
      const nameCheck = checkName(el.name, { label: "Name" });
      if (!nameCheck.valid) {
        issues.push({
          id: nextId(),
          severity: "error",
          rule: "empty-name",
          message: nameCheck.message,
          elementId: el.id,
          elementName: el.name,
          elementType: el.type,
          layer: el.layer as LayerValue,
        });
      }
    }

    // ── Rule 3: Cross-layer trace link validation ──────────────────────────
    for (const trace of ctx.traceLinks) {
      const src = ctx.elements.find((e) => e.id === trace.sourceElementId);
      const tgt = ctx.elements.find((e) => e.id === trace.targetElementId);
      if (!src || !tgt) {
        issues.push({
          id: nextId(),
          severity: "error",
          rule: "dangling-trace",
          message: `References missing element`,
          elementId: src?.id ?? tgt?.id,
          elementName: src?.name ?? tgt?.name,
          elementType: src?.type ?? tgt?.type,
          layer: trace.sourceLayer as LayerValue,
        });
        continue;
      }

      const srcLayer = Layer.from(trace.sourceLayer);
      const tgtLayer = Layer.from(trace.targetLayer);

      if (trace.type === "Realization") {
        if (tgtLayer.order >= srcLayer.order) {
          issues.push({
            id: nextId(),
            severity: "error",
            rule: "realization-direction",
            message: `Realization trace must go from more concrete (higher order) to more abstract (lower order) layer`,
            elementId: src.id,
            elementName: src.name,
            elementType: src.type,
            layer: trace.sourceLayer as LayerValue,
          });
        }

        if (Math.abs(srcLayer.order - tgtLayer.order) !== 1) {
          issues.push({
            id: nextId(),
            severity: "warning",
            rule: "non-adjacent-realization",
            message: `Realization skips layers`,
            elementId: src.id,
            elementName: src.name,
            elementType: src.type,
            layer: trace.sourceLayer as LayerValue,
          });
        }
      }
    }

    // ── Rule 4: Layer completeness — SA should have at least one System ────
    const saElements = elementsByLayer.get("SA") ?? [];
    if (saElements.length > 0) {
      const hasSystem = saElements.some((e) => e.type === "System");
      if (!hasSystem) {
        issues.push({
          id: nextId(),
          severity: "info",
          rule: "missing-system",
          message: "System Analysis layer has no System element",
          layer: "SA",
        });
      }
    }

    // ── Rule 4b: EPBS should have at least one EPBSArchitecture ──────────────
    const epbsElements = elementsByLayer.get("EPBS") ?? [];
    if (epbsElements.length > 0) {
      const hasEPBSArchitecture = epbsElements.some(
        (e) => e.type === "EPBSArchitecture",
      );
      if (!hasEPBSArchitecture) {
        issues.push({
          id: nextId(),
          severity: "info",
          rule: "missing-epbs-architecture",
          message: "EPBS layer has no EPBS Architecture element",
          layer: "EPBS",
        });
      }
    }

    // ── Rule 4c: EPBS should have at least one ConfigurationItem ────────────
    if (epbsElements.length > 0) {
      const hasConfigurationItem = epbsElements.some(
        (e) => e.type === "ConfigurationItem",
      );
      if (!hasConfigurationItem) {
        issues.push({
          id: nextId(),
          severity: "warning",
          rule: "missing-configuration-item",
          message: "EPBS layer has no Configuration Item element",
          layer: "EPBS",
        });
      }
    }

    // ── Rule 4d: Every ConfigurationItem must have a kind ───────────────────
    for (const el of epbsElements) {
      if (el.type === "ConfigurationItem") {
        // The kind would be in extensionProperties
        const kind = el.properties?.configurationItemKind;
        if (!kind) {
          issues.push({
            id: nextId(),
            severity: "error",
            rule: "configuration-item-missing-kind",
            message: `ConfigurationItem "${el.name}" must have a kind (System, Subsystem, Hardware, Software)`,
            elementId: el.id,
            elementName: el.name,
            elementType: el.type,
            layer: "EPBS",
          });
        }
      }
    }

    // ── Rule 4e: Every ConfigurationItem must trace to at least one PhysicalComponent/Actor ─────────
    if (epbsElements.length > 0) {
      const traceLinksBySource = new Map<string, typeof ctx.traceLinks>();
      for (const trace of ctx.traceLinks) {
        const outgoing = traceLinksBySource.get(trace.sourceElementId) ?? [];
        outgoing.push(trace);
        traceLinksBySource.set(trace.sourceElementId, outgoing);
      }

      for (const el of epbsElements) {
        if (el.type === "ConfigurationItem") {
          const traces = traceLinksBySource.get(el.id) ?? [];
          const hasRealizationToPA = traces.some(
            (t) =>
              t.type === "Realization" &&
              (t.targetLayer === "PA" || t.targetLayer === "LA"),
          );
          if (!hasRealizationToPA) {
            issues.push({
              id: nextId(),
              severity: "warning",
              rule: "unrealized-configuration-item",
              message: `ConfigurationItem "${el.name}" has no realization trace to PhysicalComponent or PhysicalActor`,
              elementId: el.id,
              elementName: el.name,
              elementType: el.type,
              layer: "EPBS",
            });
          }
        }
      }
    }

    // ── Rule 4f: ConfigurationItemInterface must have ProvidedInterface/RequiredInterface ────────
    if (epbsElements.length > 0) {
      const interfaces = epbsElements.filter(
        (e) => e.type === "ConfigurationItemInterface",
      );
      const relationshipsBySource = new Map<string, typeof ctx.relationships>();
      for (const rel of ctx.relationships) {
        const outgoing = relationshipsBySource.get(rel.sourceElementId) ?? [];
        outgoing.push(rel);
        relationshipsBySource.set(rel.sourceElementId, outgoing);
      }

      for (const iface of interfaces) {
        const rels = relationshipsBySource.get(iface.id) ?? [];
        const hasProvidedOrRequired = rels.some(
          (r) =>
            r.type === "ProvidedInterface" || r.type === "RequiredInterface",
        );
        if (!hasProvidedOrRequired) {
          issues.push({
            id: nextId(),
            severity: "warning",
            rule: "interface-missing-connection",
            message: `ConfigurationItemInterface "${iface.name}" has no ProvidedInterface or RequiredInterface connection`,
            elementId: iface.id,
            elementName: iface.name,
            elementType: iface.type,
            layer: "EPBS",
          });
        }
      }
    }

    // ── Rule 4g: No orphan ConfigurationItem (no parent, no children, no trace) ──────────────────
    for (const el of epbsElements) {
      if (
        el.type === "ConfigurationItem" &&
        el.parentId === null &&
        !epbsElements.some((e) => e.parentId === el.id)
      ) {
        const hasTrace = ctx.traceLinks.some(
          (t) => t.sourceElementId === el.id || t.targetElementId === el.id,
        );
        if (!hasTrace) {
          issues.push({
            id: nextId(),
            severity: "warning",
            rule: "orphan-configuration-item",
            message: `ConfigurationItem "${el.name}" is orphaned (no parent, no children, no traces)`,
            elementId: el.id,
            elementName: el.name,
            elementType: el.type,
            layer: "EPBS",
          });
        }
      }
    }

    // ── Rule 5: Parent-child consistency ───────────────────────────────────
    const elementById = new Map(ctx.elements.map((e) => [e.id, e]));

    const relationshipById = new Map(
      ctx.relationships.map((relationship) => [relationship.id, relationship]),
    );
    const elementsByModel = new Map<string, ValidationContext["elements"]>();
    const exchangesByModel = new Map<
      string,
      ValidationContext["relationships"]
    >();
    for (const element of ctx.elements) {
      const existing = elementsByModel.get(element.modelId) ?? [];
      existing.push(element);
      elementsByModel.set(element.modelId, existing);
    }
    for (const relationship of ctx.relationships) {
      const modelId = elementById.get(relationship.sourceElementId)?.modelId;
      if (
        !modelId ||
        modelId !== elementById.get(relationship.targetElementId)?.modelId
      )
        continue;
      const existing = exchangesByModel.get(modelId) ?? [];
      existing.push(relationship);
      exchangesByModel.set(modelId, existing);
    }
    const isExchangeItem = (id: unknown, modelId: string) => {
      const item = typeof id === "string" ? elementById.get(id) : undefined;
      return item?.modelId === modelId && item.type.endsWith("ExchangeItem");
    };

    const realizedToOA = new Set(
      ctx.traceLinks
        .filter((trace) => {
          if (
            trace.type !== "Realization" ||
            trace.sourceLayer !== "SA" ||
            trace.targetLayer !== "OA"
          )
            return false;
          const source = elementById.get(trace.sourceElementId);
          const target = elementById.get(trace.targetElementId);
          return (
            source?.layer === "SA" &&
            target?.layer === "OA" &&
            TRACE_RULES.some(
              (rule) =>
                rule.type === "Realization" &&
                rule.sourceLayer.value === "SA" &&
                rule.targetLayer.value === "OA" &&
                rule.sourceTypes.some((type) => type === source.type) &&
                rule.targetTypes.some((type) => type === target.type),
            )
          );
        })
        .map((trace) => trace.sourceElementId),
    );

    const functionKey = (el: ValidationContext["elements"][number]) =>
      JSON.stringify([el.modelId, el.properties?.capellaSemanticId ?? el.id]);
    const functionOwner = (el: ValidationContext["elements"][number]) => {
      if (ElementType.tryFrom(el.type)?.isFunction()) return el;
      if (!/Function(Input|Output)Port$/.test(el.type) || !el.parentId) return undefined;
      const owner = elementById.get(el.parentId);
      return owner && ElementType.tryFrom(owner.type)?.isFunction() ? owner : undefined;
    };
    const decomposedFunctions = new Set<string>();
    for (const child of ctx.elements) {
      const parent = child.parentId && elementById.get(child.parentId);
      if (parent && ElementType.tryFrom(parent.type)?.isFunction() && ElementType.tryFrom(child.type)?.isFunction()) {
        decomposedFunctions.add(functionKey(parent));
      }
    }

    // ── Rule 5b: Actor interactions must use a valid relation ────────────
    for (const rel of ctx.relationships) {
      const source = elementById.get(rel.sourceElementId);
      const target = elementById.get(rel.targetElementId);
      if (source && target && (rel.type === "FunctionalExchange" || rel.type === "OperationalExchange")) {
        const from = functionOwner(source), to = functionOwner(target);
        if (from && to) {
          const info = { relationshipId:rel.id, elementId:source.id, layer:source.layer as LayerValue, severity:"error" as const };
          if (functionKey(from) === functionKey(to)) issues.push({
            ...info,id:nextId(),rule:"DCOM_23",message:"A functional exchange cannot loop back to the same function or activity",
          });
          if (decomposedFunctions.has(functionKey(from)) || decomposedFunctions.has(functionKey(to))) issues.push({
            ...info,id:nextId(),rule:"DCOM_20",message:"A functional exchange must connect leaf functions or activities",
          });
        }
      }
      const allocated = rel.properties?.allocatedFunctionalExchangeIds;
      const conveyed = rel.properties?.conveyedExchangeItemIds;
      if (
        source &&
        ((allocated !== undefined &&
          (rel.type !== "ComponentExchange" ||
            !Array.isArray(allocated) ||
            allocated.some((id) => {
              const exchange = relationshipById.get(id);
              return (
                exchange?.type !== "FunctionalExchange" ||
                elementById.get(exchange.sourceElementId)?.modelId !==
                  source.modelId ||
                elementById.get(exchange.targetElementId)?.modelId !==
                  source.modelId
              );
            }))) ||
          (conveyed !== undefined &&
            (!Array.isArray(conveyed) ||
              conveyed.some((id) => !isExchangeItem(id, source.modelId)))))
      ) {
        issues.push({
          id: nextId(),
          severity: "error",
          rule: "invalid-exchange-allocation",
          message:
            "The exchange references a missing or incompatible allocation",
          relationshipId: rel.id,
          elementId: source.id,
          layer: source.layer as LayerValue,
        });
      }
      const sourceType = source && ElementType.tryFrom(source.type);
      const targetType = target && ElementType.tryFrom(target.type);
      if (
        source &&
        target &&
        sourceType &&
        targetType &&
        (sourceType.isPort() ||
          targetType.isPort() ||
          rel.type === "DeploymentLink") &&
        (source.modelId !== target.modelId ||
          source.id === target.id ||
          !ConnectionPolicy.isAllowed(
            sourceType,
            targetType,
            RelationshipType.from(rel.type),
          ))
      ) {
        issues.push({
          id: nextId(),
          severity: "error",
          rule: "invalid-architecture-endpoints",
          message: `"${rel.type}" cannot connect "${source.name}" to "${target.name}"`,
          elementId: source.id,
          elementName: source.name,
          elementType: source.type,
          relationshipId: rel.id,
          layer: source.layer as LayerValue,
        });
      }
      if (
        source &&
        target &&
        source.type.endsWith("Actor") &&
        target.type.endsWith("Actor") &&
        !ConnectionPolicy.isAllowed(
          ElementType.from(source.type),
          ElementType.from(target.type),
          RelationshipType.from(rel.type),
        )
      ) {
        issues.push({
          id: nextId(),
          severity: "error",
          rule: "invalid-actor-relationship",
          message: `Relationship "${rel.type}" is not valid between actors "${source.name}" and "${target.name}".`,
          elementId: source.id,
          elementName: source.name,
          elementType: source.type,
          relationshipId: rel.id,
          layer: source.layer as LayerValue,
        });
      }
    }

    for (const el of ctx.elements) {
      const path = el.properties?.exchangePath;
      const graph = el.properties?.chainGraph;
      if (
        graph !== undefined &&
        !resolveChainGraph(
          el.id,
          (elementsByModel.get(el.modelId) ?? []).map((candidate) => ({
            ...candidate,
            properties: candidate.properties as
              | import("../entities/element").ElementProperties
              | undefined,
          })),
          exchangesByModel.get(el.modelId) ?? [],
        )
      ) {
        issues.push({
          id: nextId(),
          severity: "error",
          rule: "invalid-chain-graph",
          message: `"${el.name}" contains an incompatible or recursive chain reference or sequence link`,
          elementId: el.id,
          elementName: el.name,
          elementType: el.type,
          layer: el.layer as LayerValue,
        });
      }
      const itemIds = el.properties?.exchangeItemIds;
      if (
        (graph === undefined &&
          path !== undefined &&
          (!Array.isArray(path) ||
            !resolveExchangePath(
              path,
              elementsByModel.get(el.modelId) ?? [],
              exchangesByModel.get(el.modelId) ?? [],
              el.layer === "OA",
            ))) ||
        (itemIds !== undefined &&
          (!Array.isArray(itemIds) ||
            itemIds.some((id) => !isExchangeItem(id, el.modelId))))
      ) {
        issues.push({
          id: nextId(),
          severity: "error",
          rule: "invalid-path-or-interface",
          message: `"${el.name}" references a missing or incompatible exchange or item`,
          elementId: el.id,
          elementName: el.name,
          elementType: el.type,
          layer: el.layer as LayerValue,
        });
      }
      if (
        ["PhysicalPart", "PhysicalNodePart", "PhysicalActorPart"].includes(
          el.type,
        )
      ) {
        const expectedDefinition =
          el.type === "PhysicalNodePart"
            ? "PhysicalNode"
            : el.type === "PhysicalActorPart"
              ? "PhysicalActor"
              : "PhysicalComponent";
        const definitionId = el.properties?.partDefinitionId;
        const definition =
          typeof definitionId === "string"
            ? elementById.get(definitionId)
            : undefined;
        if (
          !definition ||
          definition.type !== expectedDefinition ||
          definition.modelId !== el.modelId
        ) {
          issues.push({
            id: nextId(),
            severity: "error",
            rule: "invalid-part-definition",
            message: `"${el.name}" needs a compatible physical definition from the same model`,
            elementId: el.id,
            elementName: el.name,
            elementType: el.type,
            layer: "PA",
          });
        }
      }
      const type = ElementType.tryFrom(el.type);
      if (
        el.layer === "SA" &&
        (el.type === "SystemActor" || el.type === "SystemCapability") &&
        !realizedToOA.has(el.id)
      ) {
        issues.push({
          id: nextId(),
          severity: "warning",
          rule: "missing-operational-realization",
          message: `"${el.name}" has no realization to a compatible Operational Analysis element`,
          elementId: el.id,
          elementName: el.name,
          elementType: el.type,
          layer: "SA",
        });
      }
      const parent = el.parentId ? elementById.get(el.parentId) : undefined;
      const parentType = parent && ElementType.tryFrom(parent.type);
      if (
        type?.isPort() &&
        (!parent ||
          !parentType ||
          parent.layer !== el.layer ||
          parent.modelId !== el.modelId ||
          !canOwnArchitecturePort(type.value, parentType.value))
      ) {
        issues.push({
          id: nextId(),
          severity: "error",
          rule: "invalid-port-owner",
          message: `Port "${el.name}" needs a compatible owner in the same model and layer`,
          elementId: el.id,
          elementName: el.name,
          elementType: el.type,
          layer: el.layer as LayerValue,
        });
      }
      if (el.parentId) {
        const isOperationalActorInEntity =
          el.type === "OperationalActor" &&
          el.layer === "OA" &&
          parent?.type === "OperationalEntity" &&
          parent.layer === "OA";
        if (el.type.endsWith("Actor") && !isOperationalActorInEntity) {
          issues.push({
            id: nextId(),
            severity: "error",
            rule: "actor-has-parent",
            message: `Actor "${el.name}" cannot be decomposed or nested inside another element`,
            elementId: el.id,
            elementName: el.name,
            elementType: el.type,
            layer: el.layer as LayerValue,
          });
        }
        if (!parent) {
          issues.push({
            id: nextId(),
            severity: "error",
            rule: "missing-parent",
            message: `Parent does not exist`,
            elementId: el.id,
            elementName: el.name,
            elementType: el.type,
            layer: el.layer as LayerValue,
          });
        } else if (parent.layer !== el.layer) {
          issues.push({
            id: nextId(),
            severity: "error",
            rule: "cross-layer-parent",
            message: `Parent "${parent.name}" is in a different layer`,
            elementId: el.id,
            elementName: el.name,
            elementType: el.type,
            layer: el.layer as LayerValue,
          });
        } else if (parent.type.endsWith("Actor") && !type?.isPort()) {
          issues.push({
            id: nextId(),
            severity: "error",
            rule: "actor-cannot-be-decomposed",
            message: `Actor "${parent.name}" cannot be decomposed or contain child elements`,
            elementId: el.id,
            elementName: el.name,
            elementType: el.type,
            layer: el.layer as LayerValue,
          });
        }
      }
    }

    // ── Rule 6: Duplicate element names within same model+layer ────────────
    const namesSeen = new Map<string, string[]>();
    for (const el of ctx.elements) {
      const key = `${el.modelId}:${el.layer}:${el.name.toLowerCase()}`;
      const arr = namesSeen.get(key) ?? [];
      arr.push(el.id);
      namesSeen.set(key, arr);
    }
    for (const [, ids] of Array.from(namesSeen)) {
      const distinct = new Set(ids.map(id => {
        const props = elementById.get(id)?.properties;
        return props?.capellaSemanticId ? JSON.stringify([props.capellaType,props.capellaSemanticId]) : id;
      }));
      if (distinct.size > 1) {
        for (const id of ids) {
          const el = elementById.get(id);
          if (el) {
            issues.push({
              id: nextId(),
              severity: "warning",
              rule: "duplicate-name",
              message: `Duplicate name in this layer`,
              elementId: el.id,
              elementName: el.name,
              elementType: el.type,
              layer: el.layer as LayerValue,
            });
          }
        }
      }
    }

    return issues;
  }
}
