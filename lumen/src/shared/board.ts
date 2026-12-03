// Board object model shared by the client renderer, the server layout helper and replay.
// All coordinates are in world units (1 unit = 1 CSS px at zoom 1).

export type Author = "tutor" | "student";

export interface BBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Point = [number, number, number?]; // x, y, pressure

export type ShapeKind =
  | "line"
  | "arrow"
  | "curved_arrow"
  | "rect"
  | "circle"
  | "ellipse"
  | "triangle"
  | "polygon"
  | "brace";

export interface InkData {
  points: Point[];
  color: string;
  size: number;
  tool: "pen" | "highlighter";
}

export interface TextData {
  text: string;
  color?: string;
  size?: number; // font px
  font?: "hand" | "sans";
}

export interface MathData {
  latex: string;
  color?: string;
  size?: number;
}

export interface ShapeData {
  shape: ShapeKind;
  // For line/arrow/curved_arrow/brace: from/to in world coords. For rect/ellipse/circle/triangle: bbox. polygon: points.
  from?: [number, number];
  to?: [number, number];
  points?: [number, number][];
  label?: string;
  color?: string;
  fill?: string;
  rough?: boolean;
  strokeWidth?: number;
}

export interface FreehandData {
  paths: [number, number][][]; // one or more polylines (relative to bbox origin)
  color?: string;
  width?: number;
  closed?: boolean;
  label?: string;
}

export interface GraphData {
  functions: { expr: string; color?: string; label?: string; dashed?: boolean }[];
  xRange: [number, number];
  yRange: [number, number];
  points?: { x: number; y: number; label?: string; color?: string }[];
  shade?: { expr: string; from: number; to: number; color?: string; lower?: string }[];
  asymptotes?: { x?: number; y?: number }[];
  tangents?: { expr: string; at: number; color?: string }[];
  xLabel?: string;
  yLabel?: string;
  animate?: { param: string; from: number; to: number; seconds?: number };
}

export interface NumberLineData {
  min: number;
  max: number;
  step?: number;
  points?: { value: number; label?: string; open?: boolean; color?: string }[];
  intervals?: { from: number; to: number; color?: string; openFrom?: boolean; openTo?: boolean }[];
}

export interface TableData {
  headers?: string[];
  rows: string[][];
  highlight?: [number, number][];
}

export interface VennData {
  sets: { label: string; items?: string[] }[]; // 2 or 3 sets
  intersection?: string[];
  title?: string;
}

export interface TreeNode {
  label: string;
  children?: TreeNode[];
}
export interface TreeData {
  root: TreeNode;
}

export interface FlowData {
  nodes: { id: string; label: string; kind?: "start" | "process" | "decision" | "end" }[];
  edges: { from: string; to: string; label?: string }[];
  direction?: "down" | "right";
}

export interface TimelineData {
  events: { when: string; label: string }[];
}

export interface MoleculeData {
  smiles: string;
  name?: string;
}

export interface CodeData {
  code: string;
  language: string;
  title?: string;
}

export interface StickyData {
  text: string;
  color?: string;
}

export interface ImageData {
  src: string; // data URL or /api/uploads/...
  alt?: string;
}

export interface MarkData {
  mark: "check" | "cross" | "look_here" | "note" | "circle" | "underline" | "highlight" | "pointer";
  note?: string;
  color?: string;
  targetId?: string;
}

export interface StepData {
  steps: { label?: string; latex?: string; text?: string; why?: string }[];
}

export type BoardObjectType =
  | "ink"
  | "text"
  | "math"
  | "shape"
  | "freehand"
  | "graph"
  | "numberline"
  | "table"
  | "venn"
  | "tree"
  | "flowchart"
  | "timeline"
  | "molecule"
  | "code"
  | "sticky"
  | "image"
  | "mark"
  | "steps";

export interface BoardDataMap {
  ink: InkData;
  text: TextData;
  math: MathData;
  shape: ShapeData;
  freehand: FreehandData;
  graph: GraphData;
  numberline: NumberLineData;
  table: TableData;
  venn: VennData;
  tree: TreeData;
  flowchart: FlowData;
  timeline: TimelineData;
  molecule: MoleculeData;
  code: CodeData;
  sticky: StickyData;
  image: ImageData;
  mark: MarkData;
  steps: StepData;
}

export interface BoardObject<T extends BoardObjectType = BoardObjectType> {
  id: string;
  page: number;
  author: Author;
  type: T;
  bbox: BBox;
  data: BoardDataMap[T];
  createdAt: number;
  /** milliseconds the reveal animation should take (tutor objects) */
  duration?: number;
}

export type AnyBoardObject = { [K in BoardObjectType]: BoardObject<K> }[BoardObjectType];

export function bboxUnion(a: BBox, b: BBox): BBox {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

export function bboxIntersects(a: BBox, b: BBox, pad = 0): boolean {
  return a.x - pad < b.x + b.w && a.x + a.w + pad > b.x && a.y - pad < b.y + b.h && a.y + a.h + pad > b.y;
}

export function bboxContains(a: BBox, x: number, y: number, pad = 0): boolean {
  return x >= a.x - pad && x <= a.x + a.w + pad && y >= a.y - pad && y <= a.y + a.h + pad;
}

export function pointsBBox(points: { 0: number; 1: number }[], pad = 0): BBox {
  if (!points.length) return { x: 0, y: 0, w: 0, h: 0 };
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of points) {
    if (p[0] < minX) minX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
  }
  return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
}

export const round = (n: number) => Math.round(n);

/** A short text label describing an object, used in the board description given to Claude. */
export function describeObject(o: AnyBoardObject): string {
  const b = o.bbox;
  const where = `at (${round(b.x)},${round(b.y)}) size ${round(b.w)}x${round(b.h)}`;
  const who = o.author === "student" ? "STUDENT" : "tutor";
  switch (o.type) {
    case "ink":
      return `${o.id} [${who} ink stroke] ${where}`;
    case "text":
      return `${o.id} [${who} text "${clip(o.data.text)}"] ${where}`;
    case "math":
      return `${o.id} [${who} math $${clip(o.data.latex)}$] ${where}`;
    case "shape":
      return `${o.id} [${who} ${o.data.shape}${o.data.label ? ` "${clip(o.data.label)}"` : ""}] ${where}`;
    case "freehand":
      return `${o.id} [${who} sketch${o.data.label ? ` "${clip(o.data.label)}"` : ""}] ${where}`;
    case "graph":
      return `${o.id} [${who} graph of ${o.data.functions.map((f) => f.expr).join(", ")}; x ${o.data.xRange.join("..")}, y ${o.data.yRange.join("..")}] ${where}`;
    case "numberline":
      return `${o.id} [${who} number line ${o.data.min}..${o.data.max}] ${where}`;
    case "table":
      return `${o.id} [${who} table ${o.data.rows.length} rows${o.data.headers ? ` cols: ${o.data.headers.join("|")}` : ""}] ${where}`;
    case "venn":
      return `${o.id} [${who} venn ${o.data.sets.map((s) => s.label).join(" / ")}] ${where}`;
    case "tree":
      return `${o.id} [${who} tree rooted at "${clip(o.data.root.label)}"] ${where}`;
    case "flowchart":
      return `${o.id} [${who} flowchart ${o.data.nodes.length} nodes] ${where}`;
    case "timeline":
      return `${o.id} [${who} timeline ${o.data.events.length} events] ${where}`;
    case "molecule":
      return `${o.id} [${who} molecule ${o.data.name ?? o.data.smiles}] ${where}`;
    case "code":
      return `${o.id} [${who} ${o.data.language} code] ${where}`;
    case "sticky":
      return `${o.id} [${who} sticky note "${clip(o.data.text)}"] ${where}`;
    case "image":
      return `${o.id} [${who} image${o.data.alt ? ` "${clip(o.data.alt)}"` : ""}] ${where}`;
    case "mark":
      return `${o.id} [${who} ${o.data.mark} mark${o.data.note ? ` "${clip(o.data.note)}"` : ""}${o.data.targetId ? ` on ${o.data.targetId}` : ""}] ${where}`;
    case "steps":
      return `${o.id} [${who} ${o.data.steps.length} worked steps] ${where}`;
  }
}

function clip(s: string, n = 60) {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
}

/** Rough size estimate used before the client reports real measurements. */
export function estimateSize(type: BoardObjectType, data: any): { w: number; h: number } {
  switch (type) {
    case "text": {
      const size = data.size ?? 30;
      const lines = String(data.text).split("\n");
      const longest = Math.max(...lines.map((l: string) => l.length));
      return { w: Math.max(40, longest * size * 0.46), h: lines.length * size * 1.25 };
    }
    case "math": {
      const size = data.size ?? 30;
      const visible = String(data.latex)
        .replace(/\\(frac|sqrt|left|right|cdot|times|quad|,|;|!|text|mathrm|displaystyle)/g, " ")
        .replace(/[{}\\^_]/g, "");
      const tall = /\\frac|\\int|\\sum|\\sqrt/.test(data.latex);
      return { w: Math.max(40, visible.length * size * 0.5), h: size * (tall ? 2.2 : 1.4) };
    }
    case "graph":
      return { w: data.width ?? 420, h: data.height ?? 300 };
    case "numberline":
      return { w: data.width ?? 520, h: 80 };
    case "table": {
      const cols = Math.max(data.headers?.length ?? 0, ...data.rows.map((r: string[]) => r.length));
      const rows = data.rows.length + (data.headers ? 1 : 0);
      return { w: Math.max(160, cols * 130), h: rows * 44 };
    }
    case "venn":
      return { w: data.sets?.length === 3 ? 440 : 460, h: data.sets?.length === 3 ? 400 : 290 };
    case "tree": {
      const depth = treeDepth(data.root);
      const leaves = treeLeaves(data.root);
      return { w: Math.max(200, leaves * 130), h: depth * 90 };
    }
    case "flowchart": {
      const n = data.nodes?.length ?? 1;
      return data.direction === "right" ? { w: n * 190, h: 140 } : { w: 260, h: n * 100 };
    }
    case "timeline":
      return { w: Math.max(300, (data.events?.length ?? 1) * 150), h: 120 };
    case "molecule":
      return { w: 260, h: 200 };
    case "code": {
      const lines = String(data.code).split("\n");
      return { w: Math.min(720, Math.max(220, Math.max(...lines.map((l: string) => l.length)) * 8.6 + 40)), h: lines.length * 21 + 44 };
    }
    case "sticky":
      return { w: 200, h: 160 };
    case "steps":
      return { w: 520, h: (data.steps?.length ?? 1) * 64 };
    default:
      return { w: 200, h: 100 };
  }
}

function treeDepth(n: TreeNode): number {
  return 1 + Math.max(0, ...(n.children ?? []).map(treeDepth));
}
function treeLeaves(n: TreeNode): number {
  if (!n.children?.length) return 1;
  return n.children.reduce((a, c) => a + treeLeaves(c), 0);
}

/** How long a tutor object's reveal should take, at normal pace. Matches speaking pace (~1–2 s for an equation). */
export function revealDuration(type: BoardObjectType, data: any): number {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  switch (type) {
    case "text":
      return clamp(String(data.text).length * 55, 450, 2400);
    case "math":
      return clamp(String(data.latex).length * 45, 600, 2200);
    case "shape":
      return 700;
    case "freehand":
      return clamp((data.paths?.flat().length ?? 10) * 18, 600, 2400);
    case "graph":
      return 2200;
    case "steps":
      return clamp((data.steps?.length ?? 1) * 900, 900, 5000);
    case "mark":
      return 550;
    case "code":
      return clamp(String(data.code).length * 8, 800, 2600);
    default:
      return 1400;
  }
}
