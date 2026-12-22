import { describe, expect, it } from "vitest";
import { type ChainGraph, resolveChainGraph } from "./chain-graph";
import { isExchangeItemPayload } from "./exchange-item-payload";
import { scenarioExchangeCandidates } from "./scenario-exchange";

describe("Capella architecture behavior", () => {
  const branch: ChainGraph = {
    nodes: [
      { id: "split", kind: "control", control: "AND" },
      { id: "a", kind: "exchange", referenceId: "video" },
      { id: "b", kind: "reference", referenceId: "audio-chain" },
    ],
    sequenceLinks: [
      { sourceId: "split", targetId: "a" },
      { sourceId: "split", targetId: "b", condition: "Audio enabled" },
    ],
  };
  const flow = (id: string, from: string, to: string) => ({
    id,
    type: "FunctionalExchange",
    sourceElementId: from,
    targetElementId: to,
  });
  const exchanges = [
    flow("video", "server", "display"),
    flow("audio", "server", "speaker"),
  ];
  const elements = [
    { id: "server", type: "LogicalFunction" },
    { id: "display", type: "LogicalFunction" },
    { id: "speaker", type: "LogicalFunction" },
    {
      id: "audio-chain",
      type: "LogicalFunctionalChain",
      properties: { exchangePath: ["audio"] },
    },
    {
      id: "entertain",
      type: "LogicalFunctionalChain",
      properties: { chainGraph: branch },
    },
  ];
  it("resolves both branches and a nested legacy chain", () => {
    expect(resolveChainGraph("entertain", elements, exchanges)).toEqual({
      elementIds: ["server", "display", "speaker"],
      relationshipIds: ["video", "audio"],
    });
  });
  it("rejects recursive chain references and missing sequence endpoints", () => {
    const bad = (chainGraph: ChainGraph) =>
      elements.map((element) =>
        element.id === "entertain"
          ? { ...element, properties: { chainGraph } }
          : element,
      );
    expect(
      resolveChainGraph(
        "entertain",
        bad({
          ...branch,
          nodes: [
            ...branch.nodes,
            { id: "recurse", kind: "reference", referenceId: "entertain" },
          ],
        }),
        exchanges,
      ),
    ).toBeNull();
    expect(
      resolveChainGraph(
        "entertain",
        bad({
          ...branch,
          sequenceLinks: [{ sourceId: "split", targetId: "missing" }],
        }),
        exchanges,
      ),
    ).toBeNull();
  });
  it("resolves exchange candidates through port ownership and allocated functions without a name match", () => {
    expect(
      scenarioExchangeCandidates("server-box", "display-box", elements, [
        ...exchanges,
        {
          id: "allocate-server",
          type: "Allocation",
          sourceElementId: "server",
          targetElementId: "server-box",
        },
        {
          id: "allocate-display",
          type: "Allocation",
          sourceElementId: "display",
          targetElementId: "display-box",
        },
      ]).map((exchange) => exchange.id),
    ).toEqual(["video"]);
  });
  it("requires a real payload type and coherent multiplicity", () => {
    const dataTypes = new Set(["stream-type"]);
    const field = {
      id: "payload",
      name: "Stream",
      typeId: "stream-type",
      direction: "IN" as const,
      lower: 1,
      upper: "*" as const,
    };
    expect(
      isExchangeItemPayload(
        { mechanism: "FLOW", elements: [field] },
        dataTypes,
      ),
    ).toBe(true);
    expect(
      isExchangeItemPayload(
        { mechanism: "FLOW", elements: [{ ...field, upper: 0 }] },
        dataTypes,
      ),
    ).toBe(false);
    expect(
      isExchangeItemPayload(
        { mechanism: "FLOW", elements: [field] },
        new Set(),
      ),
    ).toBe(false);
  });
});
