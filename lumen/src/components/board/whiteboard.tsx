"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { motion, AnimatePresence } from "framer-motion";
import { useBoard, screenToWorld, visibleWorld, type Tool } from "@/lib/client/board-store";
import { useSettings, isDark } from "@/lib/client/settings";
import { bboxContains, bboxIntersects, bboxUnion, pointsBBox, type AnyBoardObject, type BBox, type InkData, type Point } from "@/shared/board";
import { BoardObjectView } from "./objects";
import { HIGHLIGHTER_SIZES, PEN_SIZES, inkPath, outline, outlineToSvgPath, resolveInkColor, splitStroke, strokeHit } from "./ink";
import { Orb, type OrbState } from "@/components/orb";
import { cn } from "@/lib/utils";

export interface WhiteboardProps {
  onStudentIdle?: () => void; // fired after the student pauses drawing
  onRequestMath?: (at: [number, number], editId?: string) => void;
  tutorState?: OrbState;
  className?: string;
  readOnly?: boolean;
}

const SHAPE_TOOLS: Tool[] = ["line", "arrow", "rect", "ellipse", "triangle"];

export function Whiteboard({ onStudentIdle, onRequestMath, tutorState = "idle", className, readOnly }: WhiteboardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inkRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const objects = useBoard((s) => s.objects);
  const order = useBoard((s) => s.order);
  const page = useBoard((s) => s.page);
  const camera = useBoard((s) => s.camera);
  const cameraAnim = useBoard((s) => s.cameraAnim);
  const viewport = useBoard((s) => s.viewport);
  const tool = useBoard((s) => s.tool);
  const selection = useBoard((s) => s.selection);
  const reveals = useBoard((s) => s.reveals);
  const cursor = useBoard((s) => s.tutorCursor);
  const yourTurn = useBoard((s) => s.yourTurn);
  const boardBg = useSettings((s) => s.settings.boardBg);
  const theme = useSettings((s) => s.settings.theme);
  const dark = useMemo(() => isDark(theme), [theme]);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---- sizing
  useEffect(() => {
    const el = containerRef.current!;
    const ro = new ResizeObserver(() => {
      useBoard.getState().setViewport(el.clientWidth, el.clientHeight);
      for (const c of [inkRef.current, liveRef.current]) {
        if (!c) continue;
        const dpr = window.devicePixelRatio || 1;
        c.width = el.clientWidth * dpr;
        c.height = el.clientHeight * dpr;
        c.style.width = el.clientWidth + "px";
        c.style.height = el.clientHeight + "px";
      }
      drawInk();
    });
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pageObjects = useMemo(() => order.map((id) => objects[id]).filter((o) => o && o.page === page), [order, objects, page]);
  const inkObjects = useMemo(() => pageObjects.filter((o) => o.type === "ink") as AnyBoardObject[], [pageObjects]);
  const layerObjects = useMemo(() => pageObjects.filter((o) => o.type !== "ink" && o.type !== "mark"), [pageObjects]);
  const markObjects = useMemo(() => pageObjects.filter((o) => o.type === "mark"), [pageObjects]);

  // ---- ink canvas (student strokes): cached Path2D, culled to the visible area
  const camRef = useRef(camera);
  camRef.current = camera;
  const drawInk = useCallback(() => {
    const c = inkRef.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    const cam = displayedCamera();
    ctx.setTransform(dpr * cam.zoom, 0, 0, dpr * cam.zoom, -cam.x * cam.zoom * dpr, -cam.y * cam.zoom * dpr);
    const vis = visibleWorld(cam, useBoard.getState().viewport);
    const isDarkNow = document.documentElement.classList.contains("dark");
    for (const o of inkObjects) {
      if (!bboxIntersects(o.bbox, vis, 20)) continue;
      const d = o.data as InkData;
      ctx.fillStyle = resolveInkColor(d.color, isDarkNow);
      ctx.globalAlpha = d.tool === "highlighter" ? 0.33 : 1;
      if (d.tool === "highlighter") ctx.globalCompositeOperation = isDarkNow ? "screen" : "multiply";
      ctx.fill(inkPath(d));
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.globalAlpha = 1;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inkObjects]);

  // During an animated camera move the CSS transition interpolates the DOM layer; mirror it for the canvas.
  const animFrom = useRef<{ cam: typeof camera; t: number } | null>(null);
  const prevCam = useRef(camera);
  function displayedCamera() {
    const a = animFrom.current;
    if (!a) return camRef.current;
    const t = Math.min(1, (performance.now() - a.t) / 500);
    const e = 1 - Math.pow(1 - t, 3);
    if (t >= 1) animFrom.current = null;
    const to = camRef.current;
    return { x: a.cam.x + (to.x - a.cam.x) * e, y: a.cam.y + (to.y - a.cam.y) * e, zoom: a.cam.zoom + (to.zoom - a.cam.zoom) * e };
  }
  useEffect(() => {
    if (cameraAnim) {
      animFrom.current = { cam: prevCam.current, t: performance.now() };
      let raf = 0;
      const loop = () => {
        drawInk();
        if (animFrom.current) raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      prevCam.current = camera;
      return () => cancelAnimationFrame(raf);
    }
    prevCam.current = camera;
    drawInk();
  }, [camera, cameraAnim, drawInk]);
  useEffect(() => {
    drawInk();
  }, [drawInk, dark]);

  // ---- tell the server what the student can see (for layout)
  useEffect(() => {
    const t = setTimeout(() => {
      const s = useBoard.getState();
      s.outbox.push({ kind: "camera", viewport: visibleWorld(s.camera, s.viewport) });
      useBoard.setState({ outbox: [...s.outbox] });
    }, 300);
    return () => clearTimeout(t);
  }, [camera, viewport]);

  // ---- pointer handling
  const live = useRef<{
    mode: "draw" | "pan" | "erase" | "shape" | "lasso" | "move" | "resize" | "laser" | "pinch" | null;
    pointerId: number;
    points: Point[];
    start: [number, number];
    last: [number, number];
    camStart: typeof camera;
    moved: Record<string, AnyBoardObject>;
    lasso: [number, number][];
    erased: Set<string>;
    pointers: Map<number, [number, number]>;
    pinchStart?: { d: number; mid: [number, number]; cam: typeof camera };
  }>({ mode: null, pointerId: -1, points: [], start: [0, 0], last: [0, 0], camStart: camera, moved: {}, lasso: [], erased: new Set(), pointers: new Map() });
  const penActive = useRef(0); // timestamp of last pen input (palm rejection)
  const [laserTrail, setLaserTrail] = useState<{ x: number; y: number; t: number }[]>([]);

  const local = (e: React.PointerEvent | PointerEvent | WheelEvent) => {
    const r = containerRef.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as [number, number];
  };

  const drawLive = () => {
    const c = liveRef.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    const cam = useBoard.getState().camera;
    ctx.setTransform(dpr * cam.zoom, 0, 0, dpr * cam.zoom, -cam.x * cam.zoom * dpr, -cam.y * cam.zoom * dpr);
    const L = live.current;
    const s = useBoard.getState();
    const isDarkNow = document.documentElement.classList.contains("dark");
    if (L.mode === "draw" && L.points.length) {
      const d: InkData = { points: L.points, color: s.color, size: s.tool === "highlighter" ? HIGHLIGHTER_SIZES[s.penSize] : PEN_SIZES[s.penSize], tool: s.tool === "highlighter" ? "highlighter" : "pen" };
      ctx.fillStyle = s.tool === "highlighter" && s.color === "auto" ? "#F5D90A" : resolveInkColor(d.color, isDarkNow);
      ctx.globalAlpha = d.tool === "highlighter" ? 0.33 : 1;
      ctx.fill(new Path2D(outlineToSvgPath(outline(d, false))));
      ctx.globalAlpha = 1;
    }
    if (L.mode === "shape") {
      const sh = shapeFrom(s.tool, L.start, L.last, shiftRef.current);
      ctx.strokeStyle = resolveInkColor(s.color, isDarkNow);
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      ctx.setLineDash([]);
      ctx.beginPath();
      previewShape(ctx, sh);
      ctx.stroke();
    }
    if (L.mode === "lasso" && L.lasso.length > 1) {
      ctx.strokeStyle = "rgba(99,102,241,.9)";
      ctx.fillStyle = "rgba(99,102,241,.07)";
      ctx.lineWidth = 1.5 / cam.zoom;
      ctx.setLineDash([6 / cam.zoom, 5 / cam.zoom]);
      ctx.beginPath();
      L.lasso.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    }
  };

  const shiftRef = useRef(false);

  const scheduleIdle = () => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    const ms = useSettings.getState().settings.glanceDelayMs;
    idleTimer.current = setTimeout(() => onStudentIdle?.(), ms);
  };

  const hitObjects = (x: number, y: number, r: number) => {
    const s = useBoard.getState();
    const out: AnyBoardObject[] = [];
    for (const id of [...s.order].reverse()) {
      const o = s.objects[id];
      if (!o || o.page !== s.page) continue;
      if (o.type === "ink" ? strokeHit(o.data as InkData, x, y, r) : bboxContains(o.bbox, x, y, r)) out.push(o);
    }
    return out;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (readOnly && useBoard.getState().tool !== "pan") return;
    if ((e.target as HTMLElement).closest("[data-ui]")) return;
    const s = useBoard.getState();
    const L = live.current;
    const p = local(e);
    L.pointers.set(e.pointerId, p);
    // Palm rejection: while a pen was used recently, ignore touch.
    if (e.pointerType === "pen") penActive.current = Date.now();
    if (e.pointerType === "touch" && Date.now() - penActive.current < 1500) return;
    if (L.pointers.size === 2 && e.pointerType === "touch") {
      // two-finger pan / pinch zoom
      const [a, b] = [...L.pointers.values()];
      L.mode = "pinch";
      L.points = [];
      drawLive();
      L.pinchStart = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], cam: s.camera };
      return;
    }
    if (L.mode) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    L.pointerId = e.pointerId;
    const [wx, wy] = screenToWorld(s.camera, p[0], p[1]);
    L.start = [wx, wy];
    L.last = [wx, wy];
    L.camStart = s.camera;
    shiftRef.current = e.shiftKey;
    const t = spaceDown || e.button === 1 ? "pan" : s.tool;
    if (t === "pan") {
      L.mode = "pan";
      L.start = p;
      return;
    }
    if (t === "pen" || t === "highlighter") {
      L.mode = "draw";
      L.points = [[wx, wy, e.pointerType === "pen" ? e.pressure : 0.5]];
      drawLive();
      if (idleTimer.current) clearTimeout(idleTimer.current);
      return;
    }
    if (t === "eraser" || t === "eraser_partial") {
      L.mode = "erase";
      L.erased = new Set();
      eraseAt(wx, wy, t === "eraser_partial");
      return;
    }
    if (SHAPE_TOOLS.includes(t)) {
      L.mode = "shape";
      return;
    }
    if (t === "laser") {
      L.mode = "laser";
      addLaser(wx, wy);
      return;
    }
    if (t === "text" || t === "sticky") {
      const id = "s" + nanoid(8);
      const o = (t === "text" ? { id, page: s.page, author: "student", type: "text", bbox: { x: wx, y: wy - 18, w: 200, h: 40 }, data: { text: "", size: 30, color: s.color === "auto" ? undefined : s.color, font: "hand" }, createdAt: Date.now() } : { id, page: s.page, author: "student", type: "sticky", bbox: { x: wx - 100, y: wy - 80, w: 200, h: 160 }, data: { text: "" }, createdAt: Date.now() }) as AnyBoardObject;
      s.studentAdd(o);
      setEditing({ id, text: "" });
      return;
    }
    if (t === "math") {
      onRequestMath?.([wx, wy]);
      return;
    }
    if (t === "select" || t === "lasso") {
      // resize handle?
      const selBox = selectionBox();
      if (selBox && Math.hypot(wx - (selBox.x + selBox.w + 6), wy - (selBox.y + selBox.h + 6)) < 14 / s.camera.zoom) {
        L.mode = "resize";
        L.moved = Object.fromEntries(s.selection.map((id) => [id, structuredClone(s.objects[id])]));
        return;
      }
      if (selBox && bboxContains(selBox, wx, wy, 6)) {
        L.mode = "move";
        L.moved = Object.fromEntries(s.selection.map((id) => [id, structuredClone(s.objects[id])]));
        return;
      }
      const hit = t === "select" ? hitObjects(wx, wy, 6 / s.camera.zoom).find((o) => o.author === "student") : undefined;
      if (hit) {
        s.select([hit.id]);
        L.mode = "move";
        L.moved = { [hit.id]: structuredClone(hit) };
        return;
      }
      L.mode = "lasso";
      L.lasso = [[wx, wy]];
      s.select([]);
    }
  };

  const addLaser = (x: number, y: number) => {
    const now = performance.now();
    setLaserTrail((t) => [...t.filter((p) => now - p.t < 900), { x, y, t: now }]);
    const st = useBoard.getState();
    useBoard.setState({ laser: [...st.laser.filter((p) => Date.now() - p.t < 6000), { x, y, t: Date.now() }] });
  };

  const eraseAt = (x: number, y: number, partial: boolean) => {
    const s = useBoard.getState();
    const r = (partial ? 10 : 8) / s.camera.zoom;
    const hits = hitObjects(x, y, r).filter((o) => o.author === "student" && !live.current.erased.has(o.id));
    if (!hits.length) return;
    if (!partial) {
      hits.forEach((h) => live.current.erased.add(h.id));
      s.studentRemove(hits.map((h) => h.id));
      return;
    }
    for (const h of hits) {
      if (h.type !== "ink") {
        s.studentRemove([h.id]);
        continue;
      }
      const runs = splitStroke(h.data as InkData, x, y, r);
      const pieces = runs.map((pts) => ({ ...h, id: "s" + nanoid(8), data: { ...(h.data as InkData), points: pts }, bbox: pointsBBox(pts, (h.data as InkData).size) }) as AnyBoardObject);
      s.studentRemove([h.id], false);
      pieces.forEach((p) => s.studentAdd(p, false));
      s.pushHistory({
        undo: () => {
          s.studentRemove(pieces.map((p) => p.id), false);
          s.studentAdd(h, false);
        },
        redo: () => {
          s.studentRemove([h.id], false);
          pieces.forEach((p) => s.studentAdd(p, false));
        },
      });
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const L = live.current;
    const s = useBoard.getState();
    const p = local(e);
    if (L.pointers.has(e.pointerId)) L.pointers.set(e.pointerId, p);
    if (L.mode === "pinch" && L.pinchStart && L.pointers.size >= 2) {
      const [a, b] = [...L.pointers.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const st = L.pinchStart;
      const zoom = Math.min(4, Math.max(0.2, (st.cam.zoom * d) / st.d));
      const [wx, wy] = screenToWorld(st.cam, st.mid[0], st.mid[1]);
      s.setCamera({ zoom, x: wx - mid[0] / zoom, y: wy - mid[1] / zoom });
      return;
    }
    if (e.pointerId !== L.pointerId || !L.mode) {
      if (s.tool === "laser" && e.buttons === 0 && e.pointerType === "mouse") {
        // hover laser for mouse users
      }
      return;
    }
    const [wx, wy] = screenToWorld(s.camera, p[0], p[1]);
    shiftRef.current = e.shiftKey;
    if (L.mode === "pan") {
      s.setCamera({ x: L.camStart.x - (p[0] - L.start[0]) / s.camera.zoom, y: L.camStart.y - (p[1] - L.start[1]) / s.camera.zoom });
      return;
    }
    if (L.mode === "draw") {
      const events = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [e.nativeEvent];
      for (const ev of events) {
        const q = local(ev);
        const [x, y] = screenToWorld(s.camera, q[0], q[1]);
        L.points.push([x, y, e.pointerType === "pen" ? ev.pressure : 0.5]);
      }
      requestAnimationFrame(drawLive);
      return;
    }
    if (L.mode === "erase") return eraseAt(wx, wy, s.tool === "eraser_partial");
    if (L.mode === "laser") return addLaser(wx, wy);
    if (L.mode === "shape" || L.mode === "lasso") {
      L.last = [wx, wy];
      if (L.mode === "lasso") L.lasso.push([wx, wy]);
      requestAnimationFrame(drawLive);
      return;
    }
    if (L.mode === "move") {
      const dx = wx - L.start[0],
        dy = wy - L.start[1];
      const objs = { ...s.objects };
      for (const [id, orig] of Object.entries(L.moved)) objs[id] = translate(orig, dx, dy);
      useBoard.setState({ objects: objs });
      return;
    }
    if (L.mode === "resize") {
      const orig = Object.values(L.moved).map((o) => o.bbox).reduce(bboxUnion);
      const sc = Math.max(0.2, Math.min(6, (wx - orig.x) / Math.max(10, orig.w)));
      const objs = { ...s.objects };
      for (const [id, o] of Object.entries(L.moved)) objs[id] = scaleObj(o, orig.x, orig.y, sc);
      useBoard.setState({ objects: objs });
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const L = live.current;
    L.pointers.delete(e.pointerId);
    const s = useBoard.getState();
    if (L.mode === "pinch") {
      if (L.pointers.size < 2) L.mode = null;
      return;
    }
    if (e.pointerId !== L.pointerId) return;
    const mode = L.mode;
    L.mode = null;
    L.pointerId = -1;
    if (mode === "draw" && L.points.length) {
      const d: InkData = { points: L.points.map(([x, y, p]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10, p === undefined ? undefined : Math.round(p * 100) / 100]) as Point[], color: s.tool === "highlighter" && s.color === "auto" ? "#F5D90A" : s.color, size: s.tool === "highlighter" ? HIGHLIGHTER_SIZES[s.penSize] : PEN_SIZES[s.penSize], tool: s.tool === "highlighter" ? "highlighter" : "pen" };
      s.studentAdd({ id: "s" + nanoid(8), page: s.page, author: "student", type: "ink", bbox: pointsBBox(d.points, d.size), data: d, createdAt: Date.now() });
      L.points = [];
      scheduleIdle();
    } else if (mode === "shape") {
      const sh = shapeFrom(s.tool, L.start, L.last, shiftRef.current);
      if (Math.hypot(L.last[0] - L.start[0], L.last[1] - L.start[1]) > 6) {
        s.studentAdd({ id: "s" + nanoid(8), page: s.page, author: "student", type: "shape", bbox: sh.bbox, data: { shape: sh.shape, from: sh.from, to: sh.to, points: sh.points, color: s.color === "auto" ? "var(--student-ink)" : s.color, rough: true }, createdAt: Date.now() } as AnyBoardObject);
        scheduleIdle();
      }
    } else if (mode === "lasso") {
      const poly = L.lasso;
      if (poly.length > 3) {
        const ids = s.order.filter((id) => {
          const o = s.objects[id];
          if (!o || o.page !== s.page) return false;
          return pointInPoly(o.bbox.x + o.bbox.w / 2, o.bbox.y + o.bbox.h / 2, poly);
        });
        s.select(ids);
      }
      L.lasso = [];
    } else if (mode === "move" || mode === "resize") {
      for (const [id, orig] of Object.entries(L.moved)) {
        const cur = useBoard.getState().objects[id];
        if (!cur || orig.author !== "student") {
          // tutor objects are not movable by the student; snap back
          if (cur) useBoard.setState({ objects: { ...useBoard.getState().objects, [id]: orig } });
          continue;
        }
        if (cur.bbox.x !== orig.bbox.x || cur.bbox.y !== orig.bbox.y || cur.bbox.w !== orig.bbox.w) s.studentUpdate(id, { bbox: cur.bbox, data: cur.data }, true, { bbox: orig.bbox, data: orig.data });
      }
      L.moved = {};
    } else if (mode === "erase" && L.erased.size) scheduleIdle();
    requestAnimationFrame(drawLive);
  };

  // wheel: ctrl/pinch = zoom, otherwise pan
  useEffect(() => {
    const el = containerRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const s = useBoard.getState();
      const [px, py] = local(e);
      if (e.ctrlKey || e.metaKey) {
        const zoom = Math.min(4, Math.max(0.2, s.camera.zoom * Math.exp(-e.deltaY * 0.01)));
        const [wx, wy] = screenToWorld(s.camera, px, py);
        s.setCamera({ zoom, x: wx - px / zoom, y: wy - py / zoom });
      } else s.setCamera({ x: s.camera.x + e.deltaX / s.camera.zoom, y: s.camera.y + e.deltaY / s.camera.zoom });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // space to pan (unless typing)
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isTyping(e) && (e.altKey || useSettings.getState().settings.listenMode === "always")) setSpaceDown(true);
    };
    const up = (e: KeyboardEvent) => e.code === "Space" && setSpaceDown(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // laser fade
  useEffect(() => {
    if (!laserTrail.length) return;
    const id = setInterval(() => setLaserTrail((t) => t.filter((p) => performance.now() - p.t < 900)), 50);
    return () => clearInterval(id);
  }, [laserTrail.length]);

  const selectionBox = () => {
    const s = useBoard.getState();
    const boxes = s.selection.map((id) => s.objects[id]?.bbox).filter(Boolean) as BBox[];
    return boxes.length ? boxes.reduce(bboxUnion) : null;
  };
  const selBox = useMemo(selectionBox, [selection, objects]); // eslint-disable-line react-hooks/exhaustive-deps

  // editing text / sticky
  const commitEdit = () => {
    if (!editing) return;
    const s = useBoard.getState();
    const o = s.objects[editing.id];
    if (o) {
      if (!editing.text.trim()) s.studentRemove([o.id], false);
      else {
        const lines = editing.text.split("\n");
        const size = (o.data as any).size ?? 30;
        const bbox = o.type === "text" ? { ...o.bbox, w: Math.max(40, Math.max(...lines.map((l) => l.length)) * size * 0.46), h: lines.length * size * 1.22 } : o.bbox;
        s.studentUpdate(o.id, { data: { text: editing.text }, bbox }, false);
        scheduleIdle();
      }
    }
    setEditing(null);
  };
  useEffect(() => {
    const onEdit = (e: Event) => {
      const id = (e as CustomEvent).detail as string;
      const o = useBoard.getState().objects[id];
      if (o && (o.type === "text" || o.type === "sticky") && o.author === "student") setEditing({ id, text: (o.data as any).text });
      else if (o && o.type === "math" && o.author === "student") onRequestMath?.([o.bbox.x, o.bbox.y], id);
    };
    window.addEventListener("lumen:edit-object", onEdit);
    return () => window.removeEventListener("lumen:edit-object", onEdit);
  }, [onRequestMath]);

  const editObj = editing ? objects[editing.id] : null;
  const worldStyle: React.CSSProperties = {
    transform: `translate(${-camera.x * camera.zoom}px, ${-camera.y * camera.zoom}px) scale(${camera.zoom})`,
    transformOrigin: "0 0",
    transition: cameraAnim ? "transform 500ms cubic-bezier(.22,1,.36,1)" : undefined,
  };
  const bgSize = boardBg === "dots" ? 24 : boardBg === "grid" ? 32 : 36;
  const cursorCss = spaceDown || tool === "pan" ? "grab" : tool === "eraser" || tool === "eraser_partial" ? "cell" : tool === "text" ? "text" : tool === "select" ? "default" : tool === "laser" ? "none" : "crosshair";

  return (
    <div
      ref={containerRef}
      className={cn("board-surface relative h-full w-full touch-none select-none overflow-hidden bg-board", boardBg !== "blank" && `board-${boardBg}`, className)}
      style={{ backgroundSize: `${bgSize * camera.zoom}px ${bgSize * camera.zoom}px`, backgroundPosition: `${-camera.x * camera.zoom}px ${-camera.y * camera.zoom}px`, cursor: cursorCss }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={(e) => {
        const s = useBoard.getState();
        const [wx, wy] = screenToWorld(s.camera, ...local(e as any));
        const hit = hitObjects(wx, wy, 4).find((o) => o.author === "student" && (o.type === "text" || o.type === "sticky" || o.type === "math"));
        if (hit) window.dispatchEvent(new CustomEvent("lumen:edit-object", { detail: hit.id }));
      }}
      role="application"
      aria-label="Whiteboard. Draw with the pen, or use the toolbar."
      data-testid="whiteboard"
    >
      {/* your-turn work area */}
      <div className="pointer-events-none absolute inset-0" style={worldStyle}>
        <AnimatePresence>
          {yourTurn?.area && (
            <motion.div
              key="area"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute rounded-3xl border-2 border-dashed border-[color-mix(in_oklab,var(--accent)_35%,transparent)] bg-[color-mix(in_oklab,var(--accent)_4%,transparent)]"
              style={{ left: yourTurn.area.x, top: yourTurn.area.y, width: yourTurn.area.w, height: yourTurn.area.h }}
            >
              <span className="absolute -top-3 left-4 rounded-full bg-board px-2 text-xs font-medium text-accent">your work space</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {/* rich objects (tutor + student text/shapes/etc.) */}
      <div className="absolute inset-0" style={worldStyle}>
        {layerObjects.map((o) => (
          <BoardObjectView key={o.id} o={o} reveal={reveals[o.id]} selected={selection.includes(o.id)} />
        ))}
      </div>
      {/* student ink */}
      <canvas ref={inkRef} className="pointer-events-none absolute inset-0" />
      {/* tutor marks above the student's ink */}
      <div className="pointer-events-none absolute inset-0" style={worldStyle}>
        {markObjects.map((o) => (
          <BoardObjectView key={o.id} o={o} reveal={reveals[o.id]} />
        ))}
        {selBox && (
          <>
            <div className="absolute rounded-lg border-[1.5px] border-dashed border-accent" style={{ left: selBox.x - 6, top: selBox.y - 6, width: selBox.w + 12, height: selBox.h + 12 }} />
            <div className="absolute size-3 rounded-full border-2 border-accent bg-surface" style={{ left: selBox.x + selBox.w, top: selBox.y + selBox.h, transform: `scale(${1 / camera.zoom})` }} />
          </>
        )}
        {/* laser trail */}
        {laserTrail.length > 1 && (
          <svg className="absolute left-0 top-0 overflow-visible" width={1} height={1}>
            <path d={"M" + laserTrail.map((p) => `${p.x},${p.y}`).join(" L")} fill="none" stroke="#ff3b30" strokeWidth={5 / camera.zoom} strokeLinecap="round" strokeLinejoin="round" opacity={0.6} style={{ filter: "drop-shadow(0 0 6px #ff3b30)" }} />
            <circle cx={laserTrail[laserTrail.length - 1].x} cy={laserTrail[laserTrail.length - 1].y} r={6 / camera.zoom} fill="#ff3b30" style={{ filter: "drop-shadow(0 0 8px #ff3b30)" }} />
          </svg>
        )}
        {/* tutor cursor */}
        <div
          className="absolute z-10"
          style={{ left: 0, top: 0, transform: `translate(${cursor.x}px, ${cursor.y}px) scale(${1 / camera.zoom})`, transformOrigin: "0 0", transition: `transform ${cursor.moveMs}ms cubic-bezier(.4,0,.2,1), opacity 300ms`, opacity: cursor.visible ? 1 : 0 }}
          aria-hidden
        >
          <svg width="18" height="22" viewBox="0 0 18 22" className="drop-shadow-md">
            <path d="M1 1 L1 17 L5.5 13 L9 21 L12 19.6 L8.6 12 L15 12 Z" fill="url(#cg)" stroke="white" strokeWidth="1.3" strokeLinejoin="round" />
            <defs>
              <linearGradient id="cg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#6366f1" />
                <stop offset="1" stopColor="#7c3aed" />
              </linearGradient>
            </defs>
          </svg>
          <div className="ml-3 -mt-1 flex items-center gap-1.5 rounded-full bg-surface/90 py-0.5 pl-0.5 pr-2 text-[11px] font-medium text-ink shadow-md">
            <Orb size={16} state={tutorState} />
            Lumen
          </div>
        </div>
      </div>
      {/* live stroke / lasso / shape preview */}
      <canvas ref={liveRef} className="pointer-events-none absolute inset-0" />
      {/* inline text editor */}
      {editing && editObj && (
        <textarea
          data-ui
          autoFocus
          value={editing.text}
          onChange={(e) => setEditing({ ...editing, text: e.target.value })}
          onBlur={commitEdit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) (e.target as HTMLTextAreaElement).blur();
          }}
          placeholder={editObj.type === "sticky" ? "Note…" : "Type…"}
          className={cn("absolute z-20 resize-none border-none bg-transparent p-0 font-hand font-semibold leading-[1.22] text-[var(--student-ink)] outline-none", editObj.type === "sticky" && "rounded-md bg-[#FFE9A8] p-3 text-[#3a3320] shadow-lg")}
          style={{
            left: (editObj.bbox.x - camera.x) * camera.zoom,
            top: (editObj.bbox.y - camera.y) * camera.zoom,
            width: Math.max(editObj.type === "sticky" ? 200 : 260, editObj.bbox.w) * camera.zoom,
            height: Math.max(editObj.type === "sticky" ? 160 : 60, editObj.bbox.h + 20) * camera.zoom,
            fontSize: ((editObj.data as any).size ?? 22) * camera.zoom,
          }}
        />
      )}
    </div>
  );
}

export function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
}

function translate(o: AnyBoardObject, dx: number, dy: number): AnyBoardObject {
  const n = { ...o, bbox: { ...o.bbox, x: o.bbox.x + dx, y: o.bbox.y + dy } } as AnyBoardObject;
  if (o.type === "ink") (n as any).data = { ...o.data, points: (o.data as InkData).points.map(([x, y, p]) => [x + dx, y + dy, p]) };
  if (o.type === "shape") {
    const d = o.data as any;
    (n as any).data = { ...d, from: d.from && [d.from[0] + dx, d.from[1] + dy], to: d.to && [d.to[0] + dx, d.to[1] + dy], points: d.points?.map((p: number[]) => [p[0] + dx, p[1] + dy]) };
  }
  return n;
}

function scaleObj(o: AnyBoardObject, ox: number, oy: number, s: number): AnyBoardObject {
  const sp = (x: number, y: number) => [ox + (x - ox) * s, oy + (y - oy) * s];
  const b = o.bbox;
  const [nx, ny] = sp(b.x, b.y);
  const n = { ...o, bbox: { x: nx, y: ny, w: b.w * s, h: b.h * s } } as AnyBoardObject;
  if (o.type === "ink") {
    const d = o.data as InkData;
    (n as any).data = { ...d, size: d.size * s, points: d.points.map(([x, y, p]) => [...sp(x, y), p]) };
  } else if (o.type === "text" || o.type === "math") (n as any).data = { ...o.data, size: ((o.data as any).size ?? 30) * s };
  else if (o.type === "shape") {
    const d = o.data as any;
    (n as any).data = { ...d, from: d.from && sp(d.from[0], d.from[1]), to: d.to && sp(d.to[0], d.to[1]), points: d.points?.map((p: number[]) => sp(p[0], p[1])) };
  }
  return n;
}

function pointInPoly(x: number, y: number, poly: [number, number][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i],
      [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function shapeFrom(tool: Tool, a: [number, number], b: [number, number], shift: boolean) {
  let [x2, y2] = b;
  const [x1, y1] = a;
  if (shift) {
    if (tool === "line" || tool === "arrow") {
      const ang = Math.round(Math.atan2(y2 - y1, x2 - x1) / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(x2 - x1, y2 - y1);
      x2 = x1 + Math.cos(ang) * len;
      y2 = y1 + Math.sin(ang) * len;
    } else {
      const m = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
      x2 = x1 + Math.sign(x2 - x1 || 1) * m;
      y2 = y1 + Math.sign(y2 - y1 || 1) * m;
    }
  }
  const bbox = { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.max(2, Math.abs(x2 - x1)), h: Math.max(2, Math.abs(y2 - y1)) };
  const shape = tool === "rect" ? "rect" : tool === "ellipse" ? (shift ? "circle" : "ellipse") : tool === "triangle" ? "triangle" : tool === "arrow" ? "arrow" : "line";
  return { shape, bbox, from: [x1, y1] as [number, number], to: [x2, y2] as [number, number], points: undefined as [number, number][] | undefined };
}

function previewShape(ctx: CanvasRenderingContext2D, sh: ReturnType<typeof shapeFrom>) {
  const { bbox: b } = sh;
  if (sh.shape === "rect") ctx.rect(b.x, b.y, b.w, b.h);
  else if (sh.shape === "ellipse" || sh.shape === "circle") ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
  else if (sh.shape === "triangle") {
    ctx.moveTo(b.x + b.w / 2, b.y);
    ctx.lineTo(b.x + b.w, b.y + b.h);
    ctx.lineTo(b.x, b.y + b.h);
    ctx.closePath();
  } else {
    ctx.moveTo(...sh.from);
    ctx.lineTo(...sh.to);
    if (sh.shape === "arrow") {
      const a = Math.atan2(sh.to[1] - sh.from[1], sh.to[0] - sh.from[0]);
      ctx.moveTo(sh.to[0] - 14 * Math.cos(a - 0.45), sh.to[1] - 14 * Math.sin(a - 0.45));
      ctx.lineTo(...sh.to);
      ctx.lineTo(sh.to[0] - 14 * Math.cos(a + 0.45), sh.to[1] - 14 * Math.sin(a + 0.45));
    }
  }
}
