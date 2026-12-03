"use client";
import { create } from "zustand";
import { nanoid } from "nanoid";
import type { AnyBoardObject, BBox } from "@/shared/board";
import { bboxUnion } from "@/shared/board";
import type { BoardDelta } from "@/shared/protocol";

export type Tool = "select" | "lasso" | "pan" | "pen" | "highlighter" | "eraser" | "eraser_partial" | "line" | "arrow" | "rect" | "ellipse" | "triangle" | "text" | "math" | "sticky" | "laser";

export interface Camera {
  x: number; // world coord at screen left
  y: number; // world coord at screen top
  zoom: number;
}

export interface Reveal {
  start: number;
  duration: number;
}

type HistoryEntry = { undo: () => void; redo: () => void };

interface BoardState {
  objects: Record<string, AnyBoardObject>;
  order: string[];
  page: number;
  pages: number;
  camera: Camera;
  cameraAnim: boolean;
  viewport: { w: number; h: number };
  tool: Tool;
  penSize: 0 | 1 | 2;
  color: string;
  selection: string[];
  reveals: Record<string, Reveal>;
  tutorCursor: { x: number; y: number; visible: boolean; moveMs: number };
  yourTurn: { prompt: string; area?: BBox } | null;
  laser: { x: number; y: number; t: number }[];
  minimap: boolean;
  focusMode: boolean;
  clipboard: AnyBoardObject[];
  undoStack: HistoryEntry[];
  redoStack: HistoryEntry[];
  /** outbound student deltas (drained by the session hook) */
  outbox: BoardDelta[];

  // actions
  reset: (objects: AnyBoardObject[], page: number, pages: number) => void;
  setTool: (t: Tool) => void;
  setCamera: (c: Partial<Camera>, animate?: boolean) => void;
  setViewport: (w: number, h: number) => void;
  setPage: (p: number) => void;
  addPage: () => void;
  tutorAdd: (o: AnyBoardObject, reveal?: Reveal) => void;
  tutorUpdate: (id: string, patch: { bbox?: BBox; data?: any }) => void;
  tutorErase: (ids: string[]) => void;
  studentAdd: (o: AnyBoardObject, record?: boolean) => void;
  studentUpdate: (id: string, patch: { bbox?: BBox; data?: any }, record?: boolean, prev?: { bbox?: BBox; data?: any }) => void;
  studentRemove: (ids: string[], record?: boolean) => void;
  measure: (id: string, bbox: BBox) => void;
  select: (ids: string[]) => void;
  undo: () => void;
  redo: () => void;
  pushHistory: (e: HistoryEntry) => void;
  drainOutbox: () => BoardDelta[];
  focusBox: (b: BBox, animate?: boolean) => void;
  zoomToFit: () => void;
  copy: () => void;
  paste: () => void;
  clearMyInk: () => void;
}

const send = (s: BoardState, d: BoardDelta) => ({ outbox: [...s.outbox, d] });

export const STUDENT_COLORS = ["auto", "#E5484D", "#F76B15", "#E2A336", "#30A46C", "#12A594", "#0090FF", "#6E56CF", "#D6409F", "#8D8D8D"];

export const useBoard = create<BoardState>((set, get) => ({
  objects: {},
  order: [],
  page: 0,
  pages: 1,
  camera: { x: -40, y: 0, zoom: 1 },
  cameraAnim: false,
  viewport: { w: 1200, h: 800 },
  tool: "pen",
  penSize: 1,
  color: "auto",
  selection: [],
  reveals: {},
  tutorCursor: { x: 120, y: 120, visible: false, moveMs: 400 },
  yourTurn: null,
  laser: [],
  minimap: false,
  focusMode: false,
  clipboard: [],
  undoStack: [],
  redoStack: [],
  outbox: [],

  reset(objects, page, pages) {
    const map: Record<string, AnyBoardObject> = {};
    for (const o of objects) map[o.id] = o;
    set({ objects: map, order: objects.map((o) => o.id), page, pages, reveals: {}, selection: [], undoStack: [], redoStack: [], yourTurn: null });
  },
  setTool(tool) {
    set({ tool, selection: tool === "select" || tool === "lasso" ? get().selection : [] });
  },
  setCamera(c, animate = false) {
    const cam = { ...get().camera, ...c };
    cam.zoom = Math.min(4, Math.max(0.2, cam.zoom));
    set({ camera: cam, cameraAnim: animate });
    if (animate) setTimeout(() => set({ cameraAnim: false }), 520);
  },
  setViewport(w, h) {
    set({ viewport: { w, h } });
  },
  setPage(p) {
    const s = get();
    if (p === s.page) return;
    set({ page: p, selection: [], camera: { x: -40, y: 0, zoom: s.camera.zoom }, ...send(s, { kind: "page", page: p }) });
  },
  addPage() {
    const s = get();
    set({ pages: s.pages + 1 });
    get().setPage(s.pages);
  },
  tutorAdd(o, reveal) {
    const s = get();
    set({ objects: { ...s.objects, [o.id]: o }, order: [...s.order.filter((i) => i !== o.id), o.id], reveals: reveal ? { ...s.reveals, [o.id]: reveal } : s.reveals, pages: Math.max(s.pages, o.page + 1) });
  },
  tutorUpdate(id, patch) {
    const s = get();
    const o = s.objects[id];
    if (!o) return;
    set({ objects: { ...s.objects, [id]: { ...o, bbox: patch.bbox ?? o.bbox, data: patch.data ? { ...(o.data as any), ...patch.data } : o.data } as AnyBoardObject } });
  },
  tutorErase(ids) {
    const s = get();
    const objects = { ...s.objects };
    for (const id of ids) delete objects[id];
    set({ objects, order: s.order.filter((i) => !ids.includes(i)) });
  },
  studentAdd(o, record = true) {
    const s = get();
    set({ objects: { ...s.objects, [o.id]: o }, order: [...s.order, o.id], ...send(s, { kind: "add", object: o as any }) });
    if (record)
      get().pushHistory({
        undo: () => get().studentRemove([o.id], false),
        redo: () => get().studentAdd(o, false),
      });
  },
  studentUpdate(id, patch, record = true, prev) {
    const s = get();
    const o = s.objects[id];
    if (!o) return;
    const before = prev ?? { bbox: o.bbox, data: o.data };
    const next = { ...o, bbox: patch.bbox ?? o.bbox, data: patch.data ? { ...(o.data as any), ...patch.data } : o.data } as AnyBoardObject;
    set({ objects: { ...s.objects, [id]: next }, ...send(s, { kind: "update", id, bbox: next.bbox, data: patch.data ? next.data : undefined }) });
    if (record)
      get().pushHistory({
        undo: () => get().studentUpdate(id, { bbox: before.bbox, data: before.data }, false),
        redo: () => get().studentUpdate(id, patch, false),
      });
  },
  studentRemove(ids, record = true) {
    const s = get();
    const removed = ids.map((id) => s.objects[id]).filter((o) => o && o.author === "student");
    if (!removed.length) return;
    const objects = { ...s.objects };
    for (const o of removed) delete objects[o.id];
    const rmIds = removed.map((o) => o.id);
    set({ objects, order: s.order.filter((i) => !rmIds.includes(i)), selection: s.selection.filter((i) => !rmIds.includes(i)), ...send(s, { kind: "remove", ids: rmIds }) });
    if (record)
      get().pushHistory({
        undo: () => removed.forEach((o) => get().studentAdd(o, false)),
        redo: () => get().studentRemove(rmIds, false),
      });
  },
  measure(id, bbox) {
    const s = get();
    const o = s.objects[id];
    if (!o) return;
    if (Math.abs(o.bbox.w - bbox.w) < 2 && Math.abs(o.bbox.h - bbox.h) < 2) return;
    set({ objects: { ...s.objects, [id]: { ...o, bbox } as AnyBoardObject }, ...send(s, { kind: "measure", id, bbox }) });
  },
  select(ids) {
    set({ selection: ids });
  },
  pushHistory(e) {
    const s = get();
    set({ undoStack: [...s.undoStack.slice(-199), e], redoStack: [] });
  },
  undo() {
    const s = get();
    const e = s.undoStack[s.undoStack.length - 1];
    if (!e) return;
    set({ undoStack: s.undoStack.slice(0, -1) });
    e.undo();
    set({ redoStack: [...get().redoStack, e] });
  },
  redo() {
    const s = get();
    const e = s.redoStack[s.redoStack.length - 1];
    if (!e) return;
    set({ redoStack: s.redoStack.slice(0, -1) });
    e.redo();
    set({ undoStack: [...get().undoStack, e] });
  },
  drainOutbox() {
    const o = get().outbox;
    if (o.length) set({ outbox: [] });
    return o;
  },
  focusBox(b, animate = true) {
    const { viewport, camera } = get();
    // Keep zoom unless the box doesn't fit.
    const fit = Math.min(viewport.w / (b.w + 80), viewport.h / (b.h + 80));
    const zoom = fit < camera.zoom ? Math.max(0.35, fit) : camera.zoom;
    const x = b.x - Math.max(40, (viewport.w / zoom - b.w) / 2 > 200 ? 60 : (viewport.w / zoom - b.w) / 2);
    const y = b.y - 40 / zoom;
    get().setCamera({ x: Math.min(x, b.x - 40), y, zoom }, animate);
  },
  zoomToFit() {
    const s = get();
    const objs = Object.values(s.objects).filter((o) => o.page === s.page);
    if (!objs.length) return get().setCamera({ x: -40, y: 0, zoom: 1 }, true);
    const box = objs.map((o) => o.bbox).reduce(bboxUnion);
    const zoom = Math.min(2, Math.max(0.2, Math.min(s.viewport.w / (box.w + 160), s.viewport.h / (box.h + 160))));
    get().setCamera({ zoom, x: box.x - (s.viewport.w / zoom - box.w) / 2, y: box.y - (s.viewport.h / zoom - box.h) / 2 }, true);
  },
  copy() {
    const s = get();
    set({ clipboard: s.selection.map((id) => s.objects[id]).filter(Boolean) });
  },
  paste() {
    const s = get();
    if (!s.clipboard.length) return;
    const ids: string[] = [];
    const added: AnyBoardObject[] = [];
    for (const o of s.clipboard) {
      const n = { ...structuredClone(o), id: "s" + nanoid(8), author: "student", page: s.page, createdAt: Date.now(), bbox: { ...o.bbox, x: o.bbox.x + 30, y: o.bbox.y + 30 } } as AnyBoardObject;
      if (n.type === "ink") (n.data as any).points = (n.data as any).points.map((p: number[]) => [p[0] + 30, p[1] + 30, p[2]]);
      added.push(n);
      ids.push(n.id);
      get().studentAdd(n, false);
    }
    get().pushHistory({ undo: () => get().studentRemove(ids, false), redo: () => added.forEach((o) => get().studentAdd(o, false)) });
    set({ selection: ids, clipboard: added });
  },
  clearMyInk() {
    const s = get();
    const ids = Object.values(s.objects)
      .filter((o) => o.page === s.page && o.author === "student")
      .map((o) => o.id);
    get().studentRemove(ids, true);
  },
}));

export const worldToScreen = (cam: Camera, x: number, y: number) => [(x - cam.x) * cam.zoom, (y - cam.y) * cam.zoom] as const;
export const screenToWorld = (cam: Camera, x: number, y: number) => [x / cam.zoom + cam.x, y / cam.zoom + cam.y] as const;
export const visibleWorld = (cam: Camera, vp: { w: number; h: number }): BBox => ({ x: cam.x, y: cam.y, w: vp.w / cam.zoom, h: vp.h / cam.zoom });
