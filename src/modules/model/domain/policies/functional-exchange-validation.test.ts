import { expect, it } from "vitest";
import { ValidationPolicy } from "./validation";

it("reports DCOM_20 on a composite function and DCOM_23 across occurrences of the same function", () => {
  const fn = (
    id: string,
    semantic: string,
    parentId: string | null = null,
  ) => ({
    id,
    modelId: "model",
    layer: "LA",
    type: "LogicalFunction",
    name: id,
    parentId,
    status: "DRAFT",
    properties: { capellaSemanticId: semantic },
  });
  const a = fn("a", "A"),
    b = fn("b", "A"),
    leaf = fn("c", "C", "a"),
    receiver = fn("d", "D");
  const port = (id: string, parent: string, direction: string) => ({
    ...fn(id, id, parent),
    type: `LogicalFunction${direction}Port`,
  });
  const flow = (
    id: string,
    sourceElementId: string,
    targetElementId: string,
  ) => ({ id, type: "FunctionalExchange", sourceElementId, targetElementId });
  const issues = ValidationPolicy.validate({
    elements: [
      a,
      b,
      leaf,
      receiver,
      port("out", "a", "Output"),
      port("in", "b", "Input"),
    ],
    traceLinks: [],
    relationships: [flow("loop", "out", "in"), flow("valid", "c", "d")],
  });
  expect(
    issues
      .filter((i) => i.rule.startsWith("DCOM_"))
      .map((i) => [i.rule, i.relationshipId, i.severity])
      .sort(),
  ).toEqual([
    ["DCOM_20", "loop", "error"],
    ["DCOM_23", "loop", "error"],
  ]);
});
