import { Position } from "@xyflow/react";
import { expect, it } from "vitest";
import { importedEdgePath } from "./imported-edge-path";
const ends = {
  sourceX: 10,
  sourceY: 0,
  targetX: 110,
  targetY: 50,
  sourcePosition: Position.Right,
  targetPosition: Position.Left,
};
it("anchors both ends and preserves a stored intermediate bend", () => {
  const [path, x, y] = importedEdgePath(
    {
      routing: "Manual",
      points: [
        [0, 0, -100, -50],
        [50, 0, -50, -50],
        [100, 50, 0, 0],
      ],
    },
    ends,
  );
  expect(path).toBe("M 10 0 L 60 0 L 110 50");
  expect(x).toBeGreaterThan(60);
  expect(y).toBeGreaterThan(0);
});
it("keeps a two-point rectilinear connection orthogonal", () => {
  const [path] = importedEdgePath({ routing: "Rectilinear", points: [] }, ends);
  expect(path).toContain("L");
  expect(path).not.toContain("C");
});
