// Board model + layout helper. The server keeps the authoritative board for each live lesson,
// places tutor objects in tidy rows, and describes the board to Claude each turn.
import { bboxIntersects, describeObject, estimateSize, type AnyBoardObject, type BBox } from "@/shared/board";

export const MARGIN_X = 80;
export const TOP_Y = 80;
export const ROW_GAP = 28;
export const DEFAULT_VIEWPORT: BBox = { x: 0, y: 0, w: 1280, h: 760 };

export class BoardModel {
  objects = new Map<string, AnyBoardObject>();
  page = 0;
  pages = 1;
  viewport: BBox = { ...DEFAULT_VIEWPORT };
  private counter = 0;
  /** student objects added since the last time Claude was told about them */
  newStudentIds = new Set<string>();

  constructor(objects: AnyBoardObject[] = [], pages = 1) {
    for (const o of objects) {
      this.objects.set(o.id, o);
      const n = Number(o.id.replace(/^\D+/, ""));
      if (o.author === "tutor" && Number.isFinite(n)) this.counter = Math.max(this.counter, n);
    }
    this.pages = Math.max(1, pages, ...objects.map((o) => o.page + 1));
  }

  nextId(prefix = "t") {
    this.counter += 1;
    return `${prefix}${this.counter}`;
  }

  onPage(page = this.page) {
    return [...this.objects.values()].filter((o) => o.page === page);
  }

  /** Column width used for the flow layout. */
  get columnWidth() {
    return Math.max(640, Math.min(1400, this.viewport.w - MARGIN_X * 2));
  }

  /** Bottom of the lowest object in the page's flow column. */
  flowBottom(page = this.page) {
    let bottom = TOP_Y - ROW_GAP;
    for (const o of this.onPage(page)) {
      if (o.type === "mark") continue;
      bottom = Math.max(bottom, o.bbox.y + o.bbox.h);
    }
    return bottom;
  }

  nextRowY(page = this.page) {
    return Math.round(this.flowBottom(page) + ROW_GAP);
  }

  /**
   * Choose a position for a new object of size w×h.
   * - explicit x/y: honored, but nudged down to avoid overlaps
   * - place = right_of:<id> | below:<id>
   * - otherwise: next free row at the left margin
   */
  place(w: number, h: number, opts: { x?: number; y?: number; place?: string; avoidOverlap?: boolean } = {}): BBox {
    let x = MARGIN_X;
    let y = this.nextRowY();
    const ref = opts.place?.match(/^(right_of|below|left_of|above):(.+)$/);
    if (ref) {
      const target = this.objects.get(ref[2].trim());
      if (target) {
        const b = target.bbox;
        if (ref[1] === "right_of") [x, y] = [b.x + b.w + 40, b.y];
        else if (ref[1] === "below") [x, y] = [b.x, b.y + b.h + ROW_GAP];
        else if (ref[1] === "left_of") [x, y] = [b.x - w - 40, b.y];
        else [x, y] = [b.x, b.y - h - ROW_GAP];
      }
    }
    // Keep it inside the visible width: if it would run off the right edge, drop to the next row.
    const right = Math.max(this.viewport.x + this.viewport.w, MARGIN_X + 640) - 24;
    if (typeof opts.x !== "number" && x + w > right) {
      const target = ref ? this.objects.get(ref[2].trim()) : undefined;
      if (target && ref![1] === "right_of") [x, y] = [target.bbox.x, target.bbox.y + target.bbox.h + ROW_GAP];
      else x = MARGIN_X;
      if (x + w > right) x = Math.max(this.viewport.x + 24, right - w);
    }
    if (typeof opts.x === "number") x = opts.x;
    if (typeof opts.y === "number") y = opts.y;
    const box = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
    if (opts.avoidOverlap !== false) this.resolveOverlap(box);
    return box;
  }

  private resolveOverlap(box: BBox) {
    for (let i = 0; i < 60; i++) {
      const hit = this.onPage().find((o) => o.type !== "mark" && o.type !== "ink" && bboxIntersects(o.bbox, box, 6));
      if (!hit) return;
      box.y = Math.round(hit.bbox.y + hit.bbox.h + ROW_GAP / 2);
    }
  }

  sizeFor(type: AnyBoardObject["type"], data: any) {
    return estimateSize(type, data);
  }

  add(o: AnyBoardObject) {
    this.objects.set(o.id, o);
    if (o.author === "student") this.newStudentIds.add(o.id);
    if (o.page + 1 > this.pages) this.pages = o.page + 1;
  }

  remove(ids: string[]) {
    const removed: string[] = [];
    for (const id of ids) if (this.objects.delete(id)) removed.push(id), this.newStudentIds.delete(id);
    return removed;
  }

  /** Text description of the current page for Claude. */
  describe(maxObjects = 60): string {
    const objs = this.onPage().sort((a, b) => a.bbox.y - b.bbox.y || a.bbox.x - b.bbox.x);
    const strokes = objs.filter((o) => o.type === "ink");
    const others = objs.filter((o) => o.type !== "ink");
    const lines: string[] = [];
    lines.push(`Page ${this.page + 1} of ${this.pages}. Visible viewport: x ${Math.round(this.viewport.x)}..${Math.round(this.viewport.x + this.viewport.w)}, y ${Math.round(this.viewport.y)}..${Math.round(this.viewport.y + this.viewport.h)}.`);
    lines.push(`Layout: left margin x=${MARGIN_X}, column width ${this.columnWidth}. Next free row starts at y=${this.nextRowY()}.`);
    if (!others.length && !strokes.length) lines.push("The page is empty.");
    for (const o of others.slice(-maxObjects)) lines.push("- " + describeObject(o));
    if (strokes.length) {
      // group student ink into clusters so the description stays short
      for (const c of clusterInk(strokes)) lines.push(`- STUDENT handwriting: ${c.ids.length} strokes (ids ${c.ids.slice(0, 6).join(",")}${c.ids.length > 6 ? ",…" : ""}) in region (${c.box.x},${c.box.y}) size ${c.box.w}x${c.box.h}`);
    }
    return lines.join("\n");
  }

  /** Region + summary of student work added since the last call; clears the pending set. */
  takeNewStudentWork(): { summary: string; region: BBox | null; count: number } {
    const items = [...this.newStudentIds].map((id) => this.objects.get(id)).filter(Boolean) as AnyBoardObject[];
    this.newStudentIds.clear();
    if (!items.length) return { summary: "", region: null, count: 0 };
    const box = unionAll(items.map((o) => o.bbox));
    return { summary: `${items.length} new student strokes/objects in region (${box.x},${box.y}) size ${box.w}x${box.h}`, region: box, count: items.length };
  }

  peekNewStudentRegion(): BBox | null {
    const items = [...this.newStudentIds].map((id) => this.objects.get(id)).filter(Boolean) as AnyBoardObject[];
    return items.length ? unionAll(items.map((o) => o.bbox)) : null;
  }
}

export function unionAll(boxes: BBox[]): BBox {
  let x1 = Infinity,
    y1 = Infinity,
    x2 = -Infinity,
    y2 = -Infinity;
  for (const b of boxes) {
    x1 = Math.min(x1, b.x);
    y1 = Math.min(y1, b.y);
    x2 = Math.max(x2, b.x + b.w);
    y2 = Math.max(y2, b.y + b.h);
  }
  return { x: Math.round(x1), y: Math.round(y1), w: Math.round(x2 - x1), h: Math.round(y2 - y1) };
}

function clusterInk(strokes: AnyBoardObject[]) {
  const clusters: { box: BBox; ids: string[] }[] = [];
  for (const s of strokes) {
    const c = clusters.find((c) => bboxIntersects(c.box, s.bbox, 40));
    if (c) {
      c.box = unionAll([c.box, s.bbox]);
      c.ids.push(s.id);
    } else clusters.push({ box: { ...s.bbox, x: Math.round(s.bbox.x), y: Math.round(s.bbox.y), w: Math.round(s.bbox.w), h: Math.round(s.bbox.h) }, ids: [s.id] });
  }
  return clusters;
}
