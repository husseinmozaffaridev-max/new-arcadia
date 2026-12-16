// @vitest-environment jsdom
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCanvasStore } from "../stores/canvas";
import { useCanvasHistorySync } from "./use-canvas-history";

const mockRemoveElement = vi
  .fn()
  .mockResolvedValue({ success: true, message: "ok", data: true });
const mockCreateElement = vi.fn().mockResolvedValue({
  success: true,
  message: "ok",
  data: {
    id: "el-redone",
    modelId: "model-1",
    type: "SystemActor",
    layer: "SA",
    name: "System Actor",
    properties: { status: "DRAFT" },
    parentId: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
});
const mockUpdateDiagramLayout = vi.fn().mockResolvedValue({
  success: true,
  message: "ok",
  data: {},
});

vi.mock("../../presentation/server-actions/remove-element", () => ({
  removeElement: (...args: unknown[]) => mockRemoveElement(...args),
}));

vi.mock("../../presentation/server-actions/create-element", () => ({
  createElement: (...args: unknown[]) => mockCreateElement(...args),
}));

vi.mock("../../presentation/server-actions/update-diagram-layout", () => ({
  updateDiagramLayout: (...args: unknown[]) => mockUpdateDiagramLayout(...args),
}));

vi.mock("../../presentation/server-actions/create-class-element", () => ({
  createClassElement: vi.fn().mockResolvedValue({ ok: true, data: {} }),
}));

vi.mock("../../presentation/server-actions/remove-class-element", () => ({
  removeClassElement: vi.fn().mockResolvedValue({ ok: true, data: true }),
}));

vi.mock("../../presentation/server-actions/remove-relationship", () => ({
  removeRelationship: vi.fn().mockResolvedValue({ ok: true, data: true }),
}));

vi.mock("../../presentation/server-actions/update-element", () => ({
  updateElement: vi.fn().mockResolvedValue({ ok: true, data: {} }),
}));

vi.mock(
  "../../presentation/server-actions/update-class-diagram-layout",
  () => ({
    updateClassDiagramLayout: vi.fn().mockResolvedValue({ ok: true, data: {} }),
  }),
);

describe("useCanvasHistorySync", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    useCanvasStore.getState().reset();
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it("deletes newly created palette element from server and invalidates explorer/model queries on undo", async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    let hookApi: ReturnType<typeof useCanvasHistorySync> | null = null;
    function Harness() {
      hookApi = useCanvasHistorySync();
      return null;
    }

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <Harness />
        </QueryClientProvider>,
      );
    });

    const store = useCanvasStore.getState();
    store.initCanvas("diag-1", "model-1", [], []);
    store.pushHistory(
      {
        kind: "create-arch-element",
        elementId: "actor-1",
        modelId: "model-1",
        elementType: "SystemActor",
        layer: "SA",
        name: "System Actor",
        parentId: null,
      },
      { nodes: [], edges: [] },
    );
    store.addNode({
      id: "actor-1",
      type: "actor-node",
      position: { x: 100, y: 100 },
      data: {
        name: "System Actor",
        elementId: "actor-1",
        elementType: "SystemActor",
        modelId: "model-1",
        status: "DRAFT",
      },
    });

    await act(async () => {
      hookApi?.undo();
    });

    expect(useCanvasStore.getState().nodes).toHaveLength(0);
    await vi.waitFor(() => {
      expect(mockRemoveElement).toHaveBeenCalledWith("actor-1");
      expect(mockUpdateDiagramLayout).toHaveBeenCalledWith({
        id: "diag-1",
        elementLayouts: [],
      });
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: ["workbench-data"],
      });
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: ["get-elements-by-model-id", "model-1"],
      });
    });

    await act(async () => {
      hookApi?.redo();
    });

    await vi.waitFor(() => {
      expect(mockCreateElement).toHaveBeenCalledWith(
        expect.objectContaining({
          modelId: "model-1",
          type: "SystemActor",
          layer: "SA",
          name: "System Actor",
        }),
      );
      expect(useCanvasStore.getState().nodes.map((n) => n.id)).toEqual([
        "el-redone",
      ]);
    });

    await act(async () => {
      root.unmount();
    });
  });
});
