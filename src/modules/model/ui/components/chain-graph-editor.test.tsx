// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { Element } from "../types/element";
import { ChainGraphEditor } from "./chain-graph-editor";

const { mutate } = vi.hoisted(() => ({ mutate: vi.fn() }));
vi.mock("../clients/update-element", () => ({
  useUpdateElement: () => ({ mutate, isPending: false }),
}));

it("persists reordered involvements without changing the direction or condition of their sequence link", async () => {
  const chain: Element = {
    id: "chain",
    name: "Play",
    type: "PhysicalFunctionalChain",
    parentId: null,
    createdAt: "",
    updatedAt: "",
    modelId: "pa",
    status: "DRAFT",
    properties: {
      status: "DRAFT",
      chainGraph: {
        nodes: [
          { id: "a", kind: "control", control: "AND" },
          { id: "b", kind: "control", control: "OR" },
        ],
        sequenceLinks: [{ sourceId: "a", targetId: "b", condition: "ready" }],
      },
    },
  };
  const host = document.createElement("div");
  const root = createRoot(host);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  try {
    await act(async () =>
      root.render(
        <ChainGraphEditor
          chain={chain}
          elements={[chain]}
          relationships={[]}
          onShow={() => {}}
          onShowOverlay={() => {}}
        />,
      ),
    );
    const move = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Move OR earlier"]',
    );
    expect(move).toBeTruthy();
    await act(async () => move!.click());
    const save = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === "Save sequence graph",
    );
    await act(async () => save!.click());
    const saved = mutate.mock.calls[0][0].properties.chainGraph;
    expect(saved.nodes.map((node: { id: string }) => node.id)).toEqual([
      "b",
      "a",
    ]);
    expect(saved.sequenceLinks).toEqual(
      chain.properties?.chainGraph?.sequenceLinks,
    );
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
