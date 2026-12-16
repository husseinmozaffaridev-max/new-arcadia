import { beforeEach, describe, expect, it } from "vitest";
import { type CanvasNode, useCanvasStore } from "./canvas";

function makeNode(id: string, parentId?: string): CanvasNode {
  return {
    id,
    type: "architecture-node",
    position: { x: 10, y: 10 },
    parentId,
    data: {
      name: id,
      elementId: id,
      elementType: parentId ? "SystemFunction" : "System",
      modelId: "model-1",
      status: "DRAFT",
      parentId: parentId ?? null,
    },
  };
}

describe("useCanvasStore undo/redo and parent ordering", () => {
  beforeEach(() => {
    useCanvasStore.getState().reset();
  });

  it("returns create-arch-element effect on undoStep and remaps IDs on redo", () => {
    const store = useCanvasStore.getState();
    const existing = makeNode("sys-1");
    store.initCanvas("diag-1", "model-1", [existing], []);

    store.pushHistory(
      {
        kind: "create-arch-element",
        elementId: "fn-temp",
        modelId: "model-1",
        elementType: "SystemFunction",
        layer: "SA",
        name: "Process",
        parentId: "sys-1",
      },
      { nodes: [existing], edges: [] },
    );
    store.addNode(makeNode("fn-temp", "sys-1"));

    expect(useCanvasStore.getState().nodes).toHaveLength(2);

    const undone = useCanvasStore.getState().undoStep();
    expect(undone?.effect).toMatchObject({
      kind: "create-arch-element",
      elementId: "fn-temp",
    });
    expect(useCanvasStore.getState().nodes.map((n) => n.id)).toEqual(["sys-1"]);

    const redone = useCanvasStore.getState().redoStep();
    expect(redone?.effect).toMatchObject({
      kind: "create-arch-element",
      elementId: "fn-temp",
    });
    expect(useCanvasStore.getState().nodes.map((n) => n.id)).toEqual([
      "sys-1",
      "fn-temp",
    ]);

    useCanvasStore.getState().remapElementId("fn-temp", "fn-recreated");
    expect(useCanvasStore.getState().nodes.map((n) => n.id)).toEqual([
      "sys-1",
      "fn-recreated",
    ]);
  });

  it("keeps parent nodes before child nodes when adding child first", () => {
    const store = useCanvasStore.getState();
    store.initCanvas("diag-1", "model-1", [makeNode("fn-1", "sys-1")], []);
    store.addNode(makeNode("sys-1"));

    expect(useCanvasStore.getState().nodes.map((n) => n.id)).toEqual([
      "sys-1",
      "fn-1",
    ]);
  });
});
