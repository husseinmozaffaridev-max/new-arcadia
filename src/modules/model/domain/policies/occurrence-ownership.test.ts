import { expect, it } from "vitest";
import { planOccurrenceReparent } from "./occurrence-ownership";

const row = (
  id: string,
  semantic: string,
  view: string,
  parentId: string | null = null,
) => ({
  id,
  parentId,
  properties: {
    capellaType: "LogicalComponent",
    capellaSemanticId: semantic,
    capellaRepresentationId: view,
  },
});
const rows = [
  row("c1", "child", "v1"),
  row("c2", "child", "v2"),
  row("c3", "child", "v3"),
  row("o1", "owner", "v1"),
  row("o2", "owner", "v2"),
];

it("uses the owner's local occurrence or its model ID when the owner is absent from a view", () => {
  expect([...planOccurrenceReparent(rows, "c1", "o1")]).toEqual([
    ["c1", "o1"],
    ["c2", "o2"],
    ["c3", "o1"],
  ]);
});
it("removes ownership from all occurrences on detach", () => {
  expect([...planOccurrenceReparent(rows, "c1", null).values()]).toEqual([
    null,
    null,
    null,
  ]);
});
it("rejects cycles introduced only in a peer view", () => {
  expect(() =>
    planOccurrenceReparent(
      [...rows.slice(0, -1), row("o2", "owner", "v2", "c2")],
      "c1",
      "o1",
    ),
  ).toThrow("cycle");
});
