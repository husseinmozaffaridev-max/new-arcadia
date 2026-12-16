// @vitest-environment jsdom
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/modules/shared/ui/components/ui/tooltip";
import { useCanvasStore } from "../stores/canvas";
import { EdgeProperties } from "./diagram-properties-panel";

const mockUpdateRelationship = vi.fn();

vi.mock("../clients/update-relationship", () => ({
  useUpdateRelationship: () => ({
    mutate: mockUpdateRelationship,
    isPending: false,
  }),
}));

vi.mock("../stores/workbench", () => ({
  isLayerEditable: () => true,
  useCanEditActiveLayer: () => true,
  useWorkbenchStore: (selector: (s: { setPanel: () => void }) => unknown) =>
    selector({ setPanel: vi.fn() }),
}));

describe("EdgeProperties (FunctionalExchange editing)", () => {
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

  it("saves edited FunctionalExchange name and description and allows clearing description", async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

    useCanvasStore.getState().initCanvas(
      "diag-1",
      "model-1",
      [
        {
          id: "fn-1",
          type: "function-node",
          position: { x: 0, y: 0 },
          data: {
            name: "Fn A",
            elementId: "fn-1",
            elementType: "SystemFunction",
            modelId: "model-1",
            status: "DRAFT",
          },
        },
        {
          id: "fn-2",
          type: "function-node",
          position: { x: 200, y: 0 },
          data: {
            name: "Fn B",
            elementId: "fn-2",
            elementType: "SystemFunction",
            modelId: "model-1",
            status: "DRAFT",
          },
        },
      ],
      [
        {
          id: "rel-1",
          type: "architecture-edge",
          source: "fn-1",
          target: "fn-2",
          data: {
            name: "FunctionalExchange",
            description: "Old desc",
            modelId: "model-1",
            relationshipId: "rel-1",
            relationshipType: "FunctionalExchange",
          },
        },
      ],
    );

    mockUpdateRelationship.mockImplementation((vars, opts) => {
      opts?.onSuccess?.({
        data: {
          id: vars.id,
          modelId: vars.modelId,
          name: vars.name,
          description: vars.description,
        },
      });
    });

    const root = createRoot(container);
    const edge = useCanvasStore.getState().edges[0];
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <EdgeProperties key={edge.id} edge={edge} />
          </TooltipProvider>
        </QueryClientProvider>,
      );
    });

    const nameInput = container.querySelector("#edge-name") as HTMLInputElement;
    const descInput = container.querySelector(
      "#edge-desc",
    ) as HTMLTextAreaElement;
    expect(nameInput.value).toBe("FunctionalExchange");
    expect(descInput.value).toBe("Old desc");

    const setReactValue = (
      el: HTMLInputElement | HTMLTextAreaElement,
      val: string,
    ) => {
      const proto =
        el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      setter?.call(el, val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };

    await act(async () => {
      setReactValue(nameInput, "Telemetry Stream");
      setReactValue(descInput, "");
    });

    const saveBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Save"),
    );
    expect(saveBtn).toBeDefined();

    await act(async () => {
      saveBtn?.click();
    });

    expect(mockUpdateRelationship).toHaveBeenCalledWith(
      {
        modelId: "model-1",
        id: "rel-1",
        name: "Telemetry Stream",
        description: "",
      },
      expect.any(Object),
    );
    expect(useCanvasStore.getState().edges[0]?.data).toMatchObject({
      name: "Telemetry Stream",
      description: "",
    });

    await act(async () => {
      root.unmount();
    });
  });
});
