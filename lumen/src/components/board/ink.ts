// Pressure-sensitive ink via perfect-freehand, cached as Path2D for fast canvas redraws.
import { getStroke } from "perfect-freehand";
import type { InkData } from "@/shared/board";

export const PEN_SIZES = [2.5, 4, 7];
export const HIGHLIGHTER_SIZES = [14, 20, 28];

export function strokeOptions(d: Pick<InkData, "size" | "tool">, last = true) {
  const hl = d.tool === "highlighter";
  return {
    size: d.size,
    thinning: hl ? 0 : 0.55,
    smoothing: 0.6,
    streamline: hl ? 0.6 : 0.45,
    simulatePressure: false,
    easing: (t: number) => t,
    start: { taper: hl ? 0 : 6, cap: true },
    end: { taper: hl ? 0 : 10, cap: true },
    last,
  };
}

/** Points may have no pressure (mouse): perfect-freehand then needs simulatePressure. */
export function outline(d: InkData, last = true) {
  const hasPressure = d.points.some((p) => p[2] !== undefined && p[2] !== 0.5);
  return getStroke(d.points as any, { ...strokeOptions(d, last), simulatePressure: !hasPressure });
}

export function outlineToSvgPath(stroke: number[][]) {
  if (!stroke.length) return "";
  const d = stroke.reduce(
    (acc: (string | number)[], [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length];
      acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
      return acc;
    },
    ["M", ...stroke[0], "Q"],
  );
  d.push("Z");
  return d.join(" ");
}

const pathCache = new WeakMap<object, Path2D>();
export function inkPath(d: InkData): Path2D {
  let p = pathCache.get(d);
  if (!p) {
    p = new Path2D(outlineToSvgPath(outline(d)));
    pathCache.set(d, p);
  }
  return p;
}

export function resolveInkColor(color: string, dark: boolean) {
  if (!color || color === "auto") return dark ? "#F2F0E8" : "#1C1B1F";
  return color;
}

/** Distance from point to segment, used by the eraser. */
export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax,
    dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx,
    y = ay + t * dy;
  return Math.hypot(px - x, py - y);
}

export function strokeHit(d: InkData, x: number, y: number, r: number) {
  const pts = d.points;
  if (pts.length === 1) return Math.hypot(pts[0][0] - x, pts[0][1] - y) < r + d.size / 2;
  for (let i = 1; i < pts.length; i++) if (distToSegment(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) < r + d.size / 2) return true;
  return false;
}

/** Partial erase: split a stroke's points into the runs that survive outside the eraser circle. */
export function splitStroke(d: InkData, x: number, y: number, r: number) {
  const runs: InkData["points"][] = [];
  let cur: InkData["points"] = [];
  for (const p of d.points) {
    if (Math.hypot(p[0] - x, p[1] - y) < r + d.size / 2) {
      if (cur.length > 1) runs.push(cur);
      cur = [];
    } else cur.push(p);
  }
  if (cur.length > 1) runs.push(cur);
  return runs;
}
