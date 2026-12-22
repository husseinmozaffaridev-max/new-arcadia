import { ElementType } from "../value-objects/element-type";
import { isExchangePathType, resolveExchangePath } from "./exchange-path";

export const CHAIN_CONTROLS = ["AND", "OR", "ITERATE"] as const;
export type ControlKind = (typeof CHAIN_CONTROLS)[number];

export function isControlKind(value: unknown): value is ControlKind {
  return CHAIN_CONTROLS.some((kind) => kind === value);
}

export type ChainNode =
  | {
      id: string;
      kind: "function" | "exchange" | "reference";
      referenceId: string;
    }
  | { id: string; kind: "control"; control: (typeof CHAIN_CONTROLS)[number] };

export type ChainSequenceLink = {
  sourceId: string;
  targetId: string;
  condition?: string;
};

export type ChainGraph = {
  nodes: ChainNode[];
  sequenceLinks: ChainSequenceLink[];
};

type ChainElement = {
  id: string;
  type: string;
  parentId?: string | null;
  properties?: { exchangePath?: string[]; chainGraph?: ChainGraph } | null;
};

type Exchange = {
  id: string;
  type: string;
  sourceElementId: string;
  targetElementId: string;
};

type Context = { elementIds: string[]; relationshipIds: string[] };

export function resolveChainGraph(
  chainId: string,
  elements: readonly ChainElement[],
  exchanges: readonly Exchange[],
): Context | null {
  const elementsById = new Map(
    elements.map((element) => [element.id, element]),
  );
  const active = new Set<string>();
  const resolved = new Set<string>();
  const elementIds = new Set<string>();
  const relationshipIds = new Set<string>();

  const collectExchange = (id: string, operational: boolean) => {
    const context = resolveExchangePath([id], elements, exchanges, operational);
    if (!context) return false;
    for (const id of context.elementIds) elementIds.add(id);
    for (const id of context.relationshipIds) relationshipIds.add(id);
    return true;
  };

  function collect(id: string): boolean {
    if (active.has(id)) return false;
    if (resolved.has(id)) return true;
    const chain = elementsById.get(id);
    if (!chain || !isExchangePathType(chain.type)) return false;
    const operational = chain.type === "OperationalProcess";
    const graph = chain.properties?.chainGraph;
    if (graph === undefined) {
      const context = resolveExchangePath(
        chain.properties?.exchangePath ?? [],
        elements,
        exchanges,
        operational,
      );
      if (!context) return false;
      for (const id of context.elementIds) elementIds.add(id);
      for (const id of context.relationshipIds) relationshipIds.add(id);
      resolved.add(id);
      return true;
    }
    if (
      !graph ||
      !Array.isArray(graph.nodes) ||
      !Array.isArray(graph.sequenceLinks)
    )
      return false;
    active.add(id);
    const nodeIds = new Set<string>();
    for (const node of graph.nodes) {
      if (
        !node ||
        typeof node.id !== "string" ||
        !node.id.trim() ||
        nodeIds.has(node.id)
      )
        return false;
      nodeIds.add(node.id);
      switch (node.kind) {
        case "function": {
          const fn = elementsById.get(node.referenceId);
          const type = fn && ElementType.tryFrom(fn.type);
          if (
            !type?.isFunction() ||
            (type.layer.value === "OA") !== operational ||
            type.layer.value !== ElementType.from(chain.type).layer.value
          )
            return false;
          elementIds.add(node.referenceId);
          break;
        }
        case "exchange":
          if (!collectExchange(node.referenceId, operational)) return false;
          break;
        case "reference":
          if (
            elementsById.get(node.referenceId)?.type !== chain.type ||
            !collect(node.referenceId)
          )
            return false;
          break;
        case "control":
          if (!CHAIN_CONTROLS.includes(node.control)) return false;
          break;
        default:
          return false;
      }
    }
    for (const link of graph.sequenceLinks) {
      if (
        !link ||
        link.sourceId === link.targetId ||
        !nodeIds.has(link.sourceId) ||
        !nodeIds.has(link.targetId) ||
        (link.condition !== undefined && typeof link.condition !== "string")
      )
        return false;
    }
    active.delete(id);
    resolved.add(id);
    return true;
  }

  return collect(chainId)
    ? { elementIds: [...elementIds], relationshipIds: [...relationshipIds] }
    : null;
}
