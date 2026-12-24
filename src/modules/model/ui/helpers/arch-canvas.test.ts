import { describe, expect, it } from "vitest";
import type { Element } from "../types/element";
import {
  buildArchEdges,
  buildArchNodes,
  nodesToArchLayouts,
} from "./arch-canvas";
import { filterArchitecture } from "./architecture-filters";

const relationships = [
  {
    id: "exchange-1",
    name: "First",
    type: "FunctionalExchange",
    sourceElementId: "a",
    targetElementId: "b",
  },
  {
    id: "exchange-2",
    name: "Second",
    type: "FunctionalExchange",
    sourceElementId: "a",
    targetElementId: "b",
  },
];
const nodes = new Set(["a", "b"]);

it("filters imported exchanges by their Capella type and ignores already hidden links when checking port usage", () => {
  const elements: Element[] = [
    {
      id: "a",
      name: "Output",
      type: "SystemFunctionOutputPort",
      parentId: null,
      modelId: "sa",
      status: "DRAFT",
      createdAt: "",
      updatedAt: "",
    },
    {
      id: "b",
      name: "Input",
      type: "SystemFunctionInputPort",
      parentId: null,
      modelId: "sa",
      status: "DRAFT",
      createdAt: "",
      updatedAt: "",
    },
  ];
  const diagramNodes = buildArchNodes(
    elements,
    elements.map(({ id }) => ({
      elementId: id,
      position: { x: 0, y: 0 },
      size: { width: 14, height: 14 },
    })),
    "sa",
    "SAB",
  );
  const diagramEdges = buildArchEdges(
    [
      {
        ...relationships[0],
        type: "CapellaReferenceLink",
        properties: {
          capellaSemanticId: "ref",
          capellaType: "FunctionalExchange",
        },
      },
    ],
    nodes,
    "sa",
    "SAB",
  );
  expect(diagramEdges).toHaveLength(1);
  expect(filterArchitecture(diagramNodes,diagramEdges.map(edge=>({...edge,hidden:true})),
    ["hide-unused-function-ports"],new Set()).nodes.map(node=>Boolean(node.hidden))).toEqual([false,false]);
  expect(filterArchitecture(diagramNodes,diagramEdges.map(edge=>({...edge,data:{...edge.data!, relationshipType:"PortAllocation" as const}})),
    ["hide-unused-function-ports"],new Set()).nodes.every(node=>node.hidden)).toBe(true);

  expect(
    filterArchitecture(
      diagramNodes,
      diagramEdges,
      ["hide-function-exchanges"],
      new Set(),
    ).edges[0].hidden,
  ).toBe(true);
  expect(
    filterArchitecture(
      diagramNodes,
      diagramEdges,
      ["hide-unused-ports"],
      new Set(),
    ).nodes.map((node) => Boolean(node.hidden)),
  ).toEqual([false, false]);
  expect(
    filterArchitecture(
      diagramNodes,
      diagramEdges.map((edge) => ({ ...edge, hidden: true })),
      ["hide-unused-ports"],
      new Set(),
    ).nodes.map((node) => node.hidden),
  ).toEqual([true, true]);
});

describe("buildArchNodes", () => {
  it("renders an operational actor and its parent as separate OEBD tree nodes", () => {
    const now = "2026-01-01T00:00:00.000Z";
    const elements: Element[] = [
      {
        id: "crew",
        modelId: "model",
        type: "OperationalEntity",
        name: "Crew",
        status: "DRAFT",
        parentId: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "cabin",
        modelId: "model",
        type: "OperationalActor",
        name: "Cabin Crew",
        status: "DRAFT",
        parentId: "crew",
        createdAt: now,
        updatedAt: now,
      },
    ];
    const layouts = [
      {
        elementId: "crew",
        position: { x: 100, y: 100 },
        size: { width: 240, height: 170 },
      },
      {
        elementId: "cabin",
        position: { x: 140, y: 150 },
        size: { width: 160, height: 60 },
      },
    ];
    const diagramNodes = buildArchNodes(elements, layouts, "model", "OEBD");
    expect(diagramNodes.find((node) => node.id === "cabin")).toMatchObject({
      position: { x: 140, y: 150 },
    });
    expect(
      diagramNodes.find((node) => node.id === "cabin")?.parentId,
    ).toBeUndefined();
    const hierarchy = buildArchEdges(
      [],
      new Set(["crew", "cabin"]),
      "model",
      "OEBD",
      elements,
      [],
    );
    expect(hierarchy).toMatchObject([
      {
        source: "cabin",
        target: "crew",
        deletable: false,
        data: { hierarchy: true, hierarchyArrow: true },
      },
    ]);
  });
});

describe("buildArchEdges", () => {
  it("shows a communication mean in OAB and OCB, but not OEBD", () => {
    const communication = [
      {
        id: "mean",
        name: "Crew-Aircraft network",
        type: "CommunicationMean",
        sourceElementId: "a",
        targetElementId: "b",
      },
    ];
    expect(buildArchEdges(communication, nodes, "model", "OAB")).toHaveLength(
      1,
    );
    expect(buildArchEdges(communication, nodes, "model", "OCB")).toHaveLength(
      1,
    );
    expect(buildArchEdges(communication, nodes, "model", "OEBD")).toHaveLength(
      0,
    );
  });

  it("shows only relationships selected for this diagram", () => {
    expect(
      buildArchEdges(
        relationships,
        nodes,
        "model",
        "OAIB",
        [],
        ["exchange-2"],
      ).map((edge) => edge.id),
    ).toEqual(["exchange-2"]);
    expect(
      buildArchEdges(relationships, nodes, "model", "OAIB", [], []).map(
        (edge) => edge.id,
      ),
    ).toEqual([]);
  });

  it("keeps automatic visibility for diagrams created before the membership field", () => {
    expect(
      buildArchEdges(relationships, nodes, "model", "OAIB", [], null).map(
        (edge) => edge.id,
      ),
    ).toEqual(["exchange-1", "exchange-2"]);
  });

  it("draws hierarchy from containment even with no selected relationships", () => {
    const edges = buildArchEdges(
      [],
      nodes,
      "model",
      "OABD",
      [{ id: "a" }, { id: "b", parentId: "a" }],
      [],
    );
    expect(edges).toHaveLength(1);
    expect(edges[0]?.data?.hierarchy).toBe(true);
  });
});

describe("container resizing and parent-first ordering", () => {
  it("orders parent containers before nested children in buildArchNodes", () => {
    const now = "2026-01-01T00:00:00.000Z";
    const elements: Element[] = [
      {
        id: "fn-1",
        modelId: "model",
        type: "SystemFunction",
        name: "Compute",
        status: "DRAFT",
        parentId: "sys-1",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "sys-1",
        modelId: "model",
        type: "System",
        name: "System",
        status: "DRAFT",
        parentId: null,
        createdAt: now,
        updatedAt: now,
      },
    ];
    const layouts = [
      {
        elementId: "fn-1",
        position: { x: 140, y: 150 },
        size: { width: 160, height: 60 },
      },
      {
        elementId: "sys-1",
        position: { x: 100, y: 100 },
        size: { width: 420, height: 280 },
      },
    ];

    const diagramNodes = buildArchNodes(elements, layouts, "model", "SAB");
    expect(diagramNodes.map((n) => n.id)).toEqual(["sys-1", "fn-1"]);
    expect(diagramNodes[0]).toMatchObject({
      width: 420,
      height: 280,
    });
    expect(diagramNodes[1]).toMatchObject({
      parentId: "sys-1",
      extent: "parent",
      position: { x: 40, y: 50 },
    });
  });

  it("extracts resized node dimensions from width, style, or measured in nodesToArchLayouts", () => {
    const layouts = nodesToArchLayouts([
      {
        id: "n1",
        position: { x: 10, y: 20 },
        width: 380,
        height: 240,
        data: { elementId: "n1" },
      },
      {
        id: "n2",
        position: { x: 30, y: 40 },
        style: { width: "300px", height: 180 },
        data: { elementId: "n2", parentId: "n1" },
        parentId: "n1",
      },
      {
        id: "n3",
        position: { x: 5, y: 5 },
        measured: { width: 210, height: 95 },
        data: { elementId: "n3" },
      },
    ]);

    expect(layouts).toEqual([
      {
        elementId: "n1",
        position: { x: 10, y: 20 },
        size: { width: 380, height: 240 },
      },
      {
        elementId: "n2",
        position: { x: 40, y: 60 },
        size: { width: 300, height: 180 },
      },
      {
        elementId: "n3",
        position: { x: 5, y: 5 },
        size: { width: 210, height: 95 },
      },
    ]);
  });
});

describe("PAB deployment occurrences", () => {
  it("uses the chosen deployed port without saving a duplicate element layout", () => {
    const make = (
      id: string,
      type: Element["type"],
      parentId: string | null = null,
    ): Element => ({
      id,
      type,
      name: id,
      parentId,
      modelId: "pa",
      status: "DRAFT",
      createdAt: "",
      updatedAt: "",
    });
    const elements = [
      make("a", "PhysicalNode"),
      make("b", "PhysicalNode"),
      make("service", "PhysicalComponent"),
      make("consumer", "PhysicalComponent"),
      make("out", "PhysicalComponentPort", "service"),
      make("in", "PhysicalComponentPort", "consumer"),
    ];
    const layouts = elements.map((element, index) => ({
      elementId: element.id,
      position: { x: index * 240, y: 0 },
      size: { width: 220, height: 100 },
    }));
    const first = {
      id: "host-a",
      name: "Primary host",
      type: "DeploymentLink",
      sourceElementId: "service",
      targetElementId: "a",
    };
    const second = {
      id: "host-b",
      name: "Alternate host",
      type: "DeploymentLink",
      sourceElementId: "service",
      targetElementId: "b",
    };
    const stream = {
      id: "stream",
      name: "Video stream",
      type: "ComponentExchange",
      sourceElementId: "out",
      targetElementId: "in",
      properties: { sourceDeploymentId: "host-b" },
    };
    const relationships = [first, second, stream];
    const nodes = buildArchNodes(elements, layouts, "pa", "PAB", relationships);
    const edges = buildArchEdges(
      relationships,
      new Set(nodes.map((node) => node.id)),
      "pa",
      "PAB",
      elements,
    );
    expect(
      nodes
        .filter((node) => node.data.elementId === "service")
        .map((node) => node.parentId),
    ).toEqual(["a", "b"]);
    expect(edges.find((edge) => edge.id === "stream")?.source).toBe(
      "deployment:host-b:out",
    );
    expect(
      nodesToArchLayouts(nodes).map((layout) => layout.elementId),
    ).toHaveLength(elements.length);
    const withoutHost = buildArchNodes(
      elements,
      layouts.filter((layout) => layout.elementId !== "b"),
      "pa",
      "PAB",
      relationships,
    );
    expect(
      buildArchEdges(
        relationships,
        new Set(withoutHost.map((node) => node.id)),
        "pa",
        "PAB",
        elements,
      ).some((edge) => edge.id === "stream"),
    ).toBe(false);
  });
});
