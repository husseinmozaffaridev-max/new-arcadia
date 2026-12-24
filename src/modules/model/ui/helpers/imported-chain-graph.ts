import {
  isControlKind,
  type ChainGraph,
} from "../../domain/policies/chain-graph";
type Occurrence = { id: string; properties?: Record<string, unknown> | null };

type RecordNode = {
  type: string;
  attributes: Record<string, string>;
  text?: string;
  children: RecordNode[];
};
export function importedChainGraph(
  chain: Occurrence,
  elements: Occurrence[],
  relationships: Occurrence[],
): ChainGraph | undefined {
  const record = chain.properties?.capellaRecord as RecordNode | undefined;
  if (record?.type !== "FunctionalChain" || !Array.isArray(record.children))
    return;
  const view = chain.properties?.capellaRepresentationId;
  function references(rows: Occurrence[]) {
    const bySemantic = new Map<string, string>();
    for (const row of rows) {
      const semantic = row.properties?.capellaSemanticId;
      if (
        typeof semantic === "string" &&
        (!bySemantic.has(semantic) ||
          row.properties?.capellaRepresentationId === view)
      )
        bySemantic.set(semantic, row.id);
    }
    return bySemantic;
  }
  const nodes = references(elements),
    edges = references(relationships);
  const graph: ChainGraph = { nodes: [], sequenceLinks: [] };
  const localMembers = new Set(
    record.children.map((item) => item.attributes.id),
  );
  function localEndpoint(
    endpoint: string | undefined,
    hierarchy: string | undefined,
  ) {
    const id = endpoint?.replace(/^#/, "");
    if (!id || localMembers.has(id)) return id;
    return (
      hierarchy
        ?.split(/\s+/)
        .map((ref) => ref.replace(/^#/, ""))
        .find((ref) => localMembers.has(ref)) ?? id
    );
  }
  for (const item of record.children) {
    const { id, source, target, involved, kind } = item.attributes;
    const from = localEndpoint(
      source,
      item.attributes.sourceReferenceHierarchy,
    );
    const to = localEndpoint(target, item.attributes.targetReferenceHierarchy);
    if (item.type === "SequenceLink" && from && to) {
      const condition = item.children
        .flatMap((c) => c.children)
        .flatMap((c) => c.children)
        .find((c) => c.text)?.text;
      graph.sequenceLinks.push({ sourceId: from, targetId: to, condition });
    } else if (item.type === "ControlNode" && isControlKind(kind)) {
      graph.nodes.push({ id, kind: "control", control: kind });
    } else if (
      involved &&
      [
        "FunctionalChainReference",
        "FunctionalChainInvolvementFunction",
        "FunctionalChainInvolvementLink",
      ].includes(item.type)
    ) {
      const memberKind =
        item.type === "FunctionalChainReference"
          ? "reference"
          : item.type === "FunctionalChainInvolvementFunction"
            ? "function"
            : "exchange";
      const semantic = involved.replace(/^#/, "");
      const referenceId =
        (memberKind === "exchange" ? edges : nodes).get(semantic) ?? semantic;
      graph.nodes.push({ id, kind: memberKind, referenceId });
      if (memberKind === "exchange" && from && to)
        graph.sequenceLinks.push(
          { sourceId: from, targetId: id },
          { sourceId: id, targetId: to },
        );
    }
  }
  return graph;
}
