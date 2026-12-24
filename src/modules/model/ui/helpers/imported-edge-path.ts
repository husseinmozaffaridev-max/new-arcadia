import { getSmoothStepPath, type Position } from "@xyflow/react";

export type SavedRoute = { routing: string; points: number[][] };
type Endpoints = {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourcePosition: Position;
  targetPosition: Position;
};

export function importedEdgePath(
  route: SavedRoute,
  ends: Endpoints,
): [string, number, number] {
  const { sourceX: sx, sourceY: sy, targetX: tx, targetY: ty } = ends;
  const bends = route.points;
  if (bends.length < 3 && ["Rectilinear", "Tree"].includes(route.routing)) {
    const [path, x, y] = getSmoothStepPath({ ...ends, borderRadius: 0 });
    return [path, x, y];
  }
  const vertices = [[sx, sy]];
  for (let i = 1; i < bends.length - 1; i++) {
    // GMF stores each bend relative to both endpoint reference positions.
    // Subtract the serialized terminal offsets so current port positions anchor the route.
    const w = i / (bends.length - 1);
    const first = bends[0],
      last = bends[bends.length - 1],
      b = bends[i];
    vertices.push([
      (sx + b[0] - first[0]) * (1 - w) + (tx + b[2] - last[2]) * w,
      (sy + b[1] - first[1]) * (1 - w) + (ty + b[3] - last[3]) * w,
    ]);
  }
  vertices.push([tx, ty]);
  const path = vertices
    .map(([x, y], i) => `${i ? "L" : "M"} ${x} ${y}`)
    .join(" ");
  const lengths = vertices
    .slice(1)
    .map(([x, y], i) => Math.hypot(x - vertices[i][0], y - vertices[i][1]));
  let remaining = lengths.reduce((a, b) => a + b, 0) / 2;
  for (let i = 0; i < lengths.length; i++) {
    if (lengths[i] > 0 && remaining <= lengths[i]) {
      const t = remaining / lengths[i];
      return [
        path,
        vertices[i][0] + (vertices[i + 1][0] - vertices[i][0]) * t,
        vertices[i][1] + (vertices[i + 1][1] - vertices[i][1]) * t,
      ];
    }
    remaining -= lengths[i];
  }
  return [path, sx, sy];
}
