import { describe, expect, it } from "vitest";
import { resolveExchangePath } from "./exchange-path";

describe("resolveExchangePath", () => {
  const elements = [
    { id: "send", type: "LogicalFunction" },
    { id: "route", type: "LogicalFunction" },
    { id: "receive", type: "LogicalFunction" },
    { id: "send-out", type: "LogicalFunctionOutputPort", parentId: "send" },
    { id: "route-in", type: "LogicalFunctionInputPort", parentId: "route" },
    { id: "route-out", type: "LogicalFunctionOutputPort", parentId: "route" },
    { id: "receive-in", type: "LogicalFunctionInputPort", parentId: "receive" },
  ];
  const relationships = [
    {
      id: "first",
      type: "FunctionalExchange",
      sourceElementId: "send-out",
      targetElementId: "route-in",
    },
    {
      id: "second",
      type: "FunctionalExchange",
      sourceElementId: "route-out",
      targetElementId: "receive-in",
    },
  ];

  it("joins exchanges through their owning functions", () => {
    expect(
      resolveExchangePath(["first", "second"], elements, relationships, false),
    ).toEqual({
      elementIds: [
        "send",
        "route",
        "send-out",
        "route-in",
        "receive",
        "route-out",
        "receive-in",
      ],
      relationshipIds: ["first", "second"],
    });
  });
  it("rejects disconnected, missing and structurally incompatible exchanges", () => {
    expect(
      resolveExchangePath(["second", "first"], elements, relationships, false),
    ).toBeNull();
    expect(
      resolveExchangePath(["missing"], elements, relationships, false),
    ).toBeNull();
    expect(
      resolveExchangePath(
        ["first"],
        elements,
        [{ ...relationships[0], type: "PhysicalLink" }],
        false,
      ),
    ).toBeNull();
  });
});
