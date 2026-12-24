import { importedChainGraph } from "../helpers/imported-chain-graph";
import { useState } from "react";
import { toast } from "sonner";
import {
  CHAIN_CONTROLS,
  type ChainGraph,
  type ChainNode,
  resolveChainGraph,
} from "../../domain/policies/chain-graph";
import { isPathExchange } from "../../domain/policies/exchange-path";
import { useUpdateElement } from "../clients/update-element";
import type { ChainOverlay } from "../helpers/chain-overlay";
import { getElementTypeInfo } from "../helpers/element";
import type { Element } from "../types/element";
import type { Relationship } from "../types/relationship";

const field = "w-full rounded border bg-background px-2 py-1";
const button = "rounded border px-2 py-1 hover:bg-muted disabled:opacity-50";

function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { id: string; name: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="block space-y-1">
      <span>{label}</span>
      <select
        className={field}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Select</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ChainGraphEditor({
  chain,
  elements,
  relationships,
  onShow,
  onShowOverlay,
}: {
  chain: Element;
  elements: Element[];
  relationships: Relationship[];
  onShowOverlay: (overlay: ChainOverlay) => void;
  onShow: (elementIds: string[], relationshipIds: string[]) => void;
}) {
  const update = useUpdateElement();
  const [graph, setGraph] = useState<ChainGraph>(() => {
    if (chain.properties?.chainGraph) return chain.properties.chainGraph;
    const imported = importedChainGraph(chain,elements,relationships);
    if(imported) return imported;
    const nodes = (chain.properties?.exchangePath ?? []).map(
      (referenceId, index) => ({
        id: `legacy-${index}`,
        kind: "exchange" as const,
        referenceId,
      }),
    );
    return {
      nodes,
      sequenceLinks: nodes.slice(1).map((node, index) => ({
        sourceId: nodes[index].id,
        targetId: node.id,
      })),
    };
  });
  const [kind, setKind] = useState<ChainNode["kind"]>("function");
  const [reference, setReference] = useState("");
  const [sourceId, setSource] = useState("");
  const [targetId, setTarget] = useState("");
  const [condition, setCondition] = useState("");
  const operational = chain.type === "OperationalProcess";
  const options =
    kind === "control"
      ? CHAIN_CONTROLS.map((control) => ({ id: control, name: control }))
      : kind === "exchange"
        ? relationships.filter((relationship) =>
            isPathExchange(relationship.type, operational),
          )
        : elements.filter((element) =>
            kind === "reference"
              ? element.id !== chain.id && element.type === chain.type
              : getElementTypeInfo(element.type).category === "function",
          );
  const labels = graph.nodes.map((node) => ({
    id: node.id,
    name:
      node.kind === "control"
        ? node.control
        : ((node.kind === "exchange" ? relationships : elements).find(
            (candidate) => candidate.id === node.referenceId,
          )?.name ?? "Missing reference"),
  }));
  const resolve = () =>
    resolveChainGraph(
      chain.id,
      elements.map((element) =>
        element.id === chain.id
          ? {
              ...element,
              properties: {
                ...element.properties,
                status: element.status,
                chainGraph: graph,
              },
            }
          : element,
      ),
      relationships,
    );

  function moveInvolvement(index: number, offset: number) {
    const nodes = [...graph.nodes];
    const destination = index + offset;
    if (destination < 0 || destination >= nodes.length) return;
    [nodes[index], nodes[destination]] = [nodes[destination], nodes[index]];
    setGraph({ ...graph, nodes });
  }

  return (
    <details className="space-y-2 border-t pt-2">
      <summary>Control nodes and sequence links</summary>
      <Select
        label="Involvement"
        value={kind}
        onChange={(value) => {
          if (!value) return;
          setKind(value as ChainNode["kind"]);
          setReference("");
        }}
        options={[
          { id: "function", name: operational ? "Activity" : "Function" },
          { id: "exchange", name: "Exchange" },
          { id: "reference", name: "Referenced chain or process" },
          { id: "control", name: "Control node" },
        ]}
      />
      <Select
        label="Element or control"
        value={reference}
        options={options}
        onChange={setReference}
      />
      <button
        type="button"
        className={button}
        disabled={!reference}
        onClick={() => {
          const id = crypto.randomUUID();
          const control = CHAIN_CONTROLS.find((value) => value === reference);
          if (kind === "control" && !control) return;
          const node: ChainNode =
            kind === "control" && control
              ? { id, kind: "control", control }
              : {
                  id,
                  kind: kind as Exclude<ChainNode["kind"], "control">,
                  referenceId: reference,
                };
          setGraph({ ...graph, nodes: [...graph.nodes, node] });
          setReference("");
        }}
      >
        Add involvement
      </button>
      {labels.map((node, index) => (
        <div key={node.id} className="flex items-center justify-between gap-2">
          <span>{node.name}</span>
          <button
            type="button"
            className={button}
            disabled={index === 0}
            aria-label={`Move ${node.name} earlier`}
            onClick={() => moveInvolvement(index, -1)}
          >
            ↑
          </button>
          <button
            type="button"
            className={button}
            disabled={index === labels.length - 1}
            aria-label={`Move ${node.name} later`}
            onClick={() => moveInvolvement(index, 1)}
          >
            ↓
          </button>
          <button
            type="button"
            className={button}
            aria-label={`Remove ${node.name}`}
            onClick={() => {
              setGraph({
                nodes: graph.nodes.filter(
                  (candidate) => candidate.id !== node.id,
                ),
                sequenceLinks: graph.sequenceLinks.filter(
                  (link) =>
                    link.sourceId !== node.id && link.targetId !== node.id,
                ),
              });
              if (sourceId === node.id) setSource("");
              if (targetId === node.id) setTarget("");
            }}
          >
            Remove
          </button>
        </div>
      ))}
      <Select
        label="Sequence source"
        value={sourceId}
        options={labels}
        onChange={setSource}
      />
      <Select
        label="Sequence target"
        value={targetId}
        options={labels}
        onChange={setTarget}
      />
      <label className="block">
        Condition
        <input
          className={field}
          value={condition}
          onChange={(event) => setCondition(event.target.value)}
        />
      </label>
      <button
        type="button"
        className={button}
        disabled={!sourceId || !targetId || sourceId === targetId}
        onClick={() => {
          setGraph({
            ...graph,
            sequenceLinks: [
              ...graph.sequenceLinks,
              { sourceId, targetId, condition: condition.trim() || undefined },
            ],
          });
          setCondition("");
        }}
      >
        Add sequence link
      </button>
      {graph.sequenceLinks.map((link, index) => (
        <div
          key={`${index}-${link.sourceId}-${link.targetId}`}
          className="flex justify-between gap-2"
        >
          <span>
            {labels.find((node) => node.id === link.sourceId)?.name} →{" "}
            {labels.find((node) => node.id === link.targetId)?.name}
            {link.condition ? ` (${link.condition})` : ""}
          </span>
          <button
            type="button"
            className={button}
            aria-label="Remove sequence link"
            onClick={() =>
              setGraph({
                ...graph,
                sequenceLinks: graph.sequenceLinks.filter(
                  (_, position) => position !== index,
                ),
              })
            }
          >
            Remove
          </button>
        </div>
      ))}
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          className={button}
          disabled={update.isPending}
          onClick={() => {
            if (!resolve())
              return toast.error("Check graph references and sequence links");
            update.mutate(
              {
                id: chain.id,
                name: chain.name,
                description: chain.description,
                properties: { status: chain.status, chainGraph: graph },
              },
              { onError: ({ message }) => toast.error(message) },
            );
          }}
        >
          Save sequence graph
        </button>
        <button
          type="button"
          className={button}
          onClick={() => {
            const context = resolve();
            if (!context)
              return toast.error("Check graph references and sequence links");
            onShow(context.elementIds, context.relationshipIds);
          }}
        >
          Show involved elements
        </button>
        <button
          type="button"
          className={button}
          disabled={!graph.nodes.length}
          onClick={() => {
            if (!resolve())
              return toast.error("Check graph references and sequence links");
            onShowOverlay({ graph, labels });
          }}
        >
          Show sequence graph on canvas
        </button>
      </div>
    </details>
  );
}
