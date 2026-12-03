"use client";
// Renderers for every board object type. Tutor objects animate in: text/math are written on
// left-to-right, shapes/graphs/diagrams are stroked, marks pop or glow. Animations resume mid-way
// (negative delays) so re-renders never restart them.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, createContext, useContext, type CSSProperties } from "react";
import rough from "roughjs";
import { Parser } from "expr-eval";
import { HelpCircle, RefreshCw } from "lucide-react";
import type { AnyBoardObject, BoardObject, TreeNode } from "@/shared/board";
import { latexToHtml, Mixed } from "./math";
import { outline, outlineToSvgPath, resolveInkColor } from "./ink";
import { useBoard, type Reveal } from "@/lib/client/board-store";
import { cn } from "@/lib/utils";

export interface BoardActions {
  whyStep?: (objectId: string, stepIndex: number) => void;
  explainStep?: (objectId: string, stepIndex: number) => void;
  editObject?: (id: string) => void;
}
export const BoardActionsContext = createContext<BoardActions>({});

const TUTOR = "var(--tutor-ink)";
const SERIES = [TUTOR, "#E5484D", "#30A46C", "#E2A336", "#0090FF"];


const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻", n: "ⁿ", x: "ˣ" };
/** SVG text can't hold KaTeX: turn simple math (x^2, \\pi, $...$) into readable Unicode. */
export function prettyLabel(s?: string) {
  if (!s) return s;
  return s
    .replace(/\$/g, "")
    .replace(/\\(cdot|times)/g, "·")
    .replace(/\\pi/g, "π")
    .replace(/\\theta/g, "θ")
    .replace(/\\infty/g, "∞")
    .replace(/\\sqrt\{([^}]*)\}/g, "√($1)")
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "$1/$2")
    .replace(/\^\{([-0-9nx]+)\}|\^([-0-9nx]+)/g, (_m, a, b) => [...(a ?? b)].map((c: string) => SUP[c] ?? c).join(""))
    .replace(/\\([a-zA-Z]+)/g, "$1")
    .replace(/[{}]/g, "");
}

function hashSeed(id: string) {
  let h = 7;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (h % 100000) + 1;
}

/** CSS variables for an in-progress reveal (or null when finished / not animated). */
function revealVars(reveal: Reveal | undefined, scale = 1): { style: CSSProperties; active: boolean } {
  if (!reveal) return { style: {}, active: false };
  const elapsed = performance.now() - reveal.start;
  if (elapsed > reveal.duration * scale + 400) return { style: {}, active: false };
  return { style: { ["--dur" as any]: `${reveal.duration * scale}ms`, ["--delay" as any]: `${-elapsed}ms` }, active: true };
}

function useMeasure(o: AnyBoardObject, enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!enabled || !ref.current) return;
    const el = ref.current;
    const report = () => {
      const w = el.offsetWidth,
        h = el.offsetHeight;
      if (w && h) useBoard.getState().measure(o.id, { x: o.bbox.x, y: o.bbox.y, w, h });
    };
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [enabled, o.id, o.bbox.x, o.bbox.y]);
  return ref;
}

const box = (o: AnyBoardObject, sized = true): CSSProperties => ({ position: "absolute", left: o.bbox.x, top: o.bbox.y, ...(sized ? { width: o.bbox.w, height: o.bbox.h } : {}) });

// ---------------------------------------------------------------------------
export const BoardObjectView = memo(function BoardObjectView({ o, reveal, selected }: { o: AnyBoardObject; reveal?: Reveal; selected?: boolean }) {
  const tutor = o.author === "tutor";
  let node: React.ReactNode = null;
  switch (o.type) {
    case "text":
      node = <TextObj o={o} reveal={reveal} />;
      break;
    case "math":
      node = <MathObj o={o} reveal={reveal} />;
      break;
    case "steps":
      node = <StepsObj o={o} reveal={reveal} />;
      break;
    case "shape":
      node = <ShapeObj o={o} reveal={reveal} />;
      break;
    case "freehand":
      node = <FreehandObj o={o} reveal={reveal} />;
      break;
    case "graph":
      node = <GraphObj o={o} reveal={reveal} />;
      break;
    case "numberline":
      node = <NumberLineObj o={o} reveal={reveal} />;
      break;
    case "table":
      node = <TableObj o={o} reveal={reveal} />;
      break;
    case "venn":
      node = <VennObj o={o} reveal={reveal} />;
      break;
    case "tree":
      node = <TreeObj o={o} reveal={reveal} />;
      break;
    case "flowchart":
      node = <FlowObj o={o} reveal={reveal} />;
      break;
    case "timeline":
      node = <TimelineObj o={o} reveal={reveal} />;
      break;
    case "molecule":
      node = <MoleculeObj o={o} reveal={reveal} />;
      break;
    case "code":
      node = <CodeObj o={o} reveal={reveal} />;
      break;
    case "sticky":
      node = <StickyObj o={o} />;
      break;
    case "image":
      node = <img src={o.data.src} alt={o.data.alt ?? ""} draggable={false} style={box(o)} className="rounded-lg object-contain shadow-hair" />;
      break;
    case "mark":
      node = <MarkObj o={o} reveal={reveal} />;
      break;
    case "ink":
      node = <InkSvg o={o} />;
      break;
  }
  return (
    <div data-obj={o.id} data-author={o.author} data-type={o.type} className={cn(tutor && "board-chalk")}>
      {node}
      {selected && <div className="pointer-events-none absolute rounded-md border-[1.5px] border-dashed border-accent" style={{ left: o.bbox.x - 6, top: o.bbox.y - 6, width: o.bbox.w + 12, height: o.bbox.h + 12 }} />}
    </div>
  );
});

// ---------------------------------------------------------------------------
function TextObj({ o, reveal }: { o: BoardObject<"text">; reveal?: Reveal }) {
  const d = o.data;
  const ref = useMeasure(o, o.author === "tutor");
  const { style, active } = revealVars(reveal);
  const lines = String(d.text).split("\n");
  const total = Math.max(1, lines.reduce((a, l) => a + l.length + 4, 0));
  const dur = reveal?.duration ?? 0;
  let acc = 0;
  const color = d.color ?? (o.author === "tutor" ? TUTOR : "var(--student-ink)");
  return (
    <div ref={ref} style={{ ...box(o, false), color, fontSize: d.size ?? 30, lineHeight: 1.22 }} className={cn("whitespace-pre select-none", d.font === "sans" ? "font-sans font-medium" : "font-hand font-semibold")}>
      {lines.map((l, i) => {
        const delay = (acc / total) * dur;
        const lineDur = ((l.length + 4) / total) * dur;
        acc += l.length + 4;
        return (
          <div key={i} className={active ? "reveal-write" : undefined} style={active ? { ["--dur" as any]: `${lineDur}ms`, ["--delay" as any]: `calc(${delay}ms + ${style["--delay" as keyof CSSProperties] ?? "0ms"})` } : undefined}>
            {l || " "}
          </div>
        );
      })}
    </div>
  );
}

function MathObj({ o, reveal }: { o: BoardObject<"math">; reveal?: Reveal }) {
  const d = o.data;
  const ref = useMeasure(o, o.author === "tutor");
  const { style, active } = revealVars(reveal);
  const html = useMemo(() => latexToHtml(d.latex), [d.latex]);
  return (
    <div ref={ref} style={{ ...box(o, false), color: d.color ?? (o.author === "tutor" ? TUTOR : "var(--student-ink)"), fontSize: d.size ?? 30, ...style }} className={cn("board-math whitespace-nowrap", active && "reveal-write")} dangerouslySetInnerHTML={{ __html: html }} />
  );
}

function StepsObj({ o, reveal }: { o: BoardObject<"steps">; reveal?: Reveal }) {
  const ref = useMeasure(o, true);
  const actions = useContext(BoardActionsContext);
  const steps = o.data.steps;
  const dur = reveal?.duration ?? 0;
  const { active } = revealVars(reveal);
  const elapsed = reveal ? performance.now() - reveal.start : 0;
  return (
    <div ref={ref} style={{ ...box(o, false), minWidth: 360, maxWidth: 820 }} className="flex flex-col gap-1.5">
      {steps.map((s, i) => {
        const per = dur / steps.length;
        const vars = active ? { ["--dur" as any]: `${per * 0.9}ms`, ["--delay" as any]: `${i * per - elapsed}ms` } : undefined;
        return (
          <div key={i} className="group relative flex items-start gap-3 rounded-xl px-2 py-1.5 transition hover:bg-[color-mix(in_oklab,var(--accent)_7%,transparent)]" data-step={i}>
            <span className={cn("mt-1.5 grid size-6 shrink-0 place-items-center rounded-full border border-[color-mix(in_oklab,var(--tutor-ink)_40%,transparent)] font-hand text-base font-bold", active && "fade-in")} style={{ color: TUTOR, ...(vars ?? {}) }}>
              {i + 1}
            </span>
            <div className={cn("min-w-0", active && "reveal-write")} style={{ color: TUTOR, ...(vars ?? {}) }}>
              {s.latex && <div className="board-math text-[28px]" dangerouslySetInnerHTML={{ __html: latexToHtml(s.latex) }} />}
              {s.text && <div className="font-hand text-[26px] font-semibold leading-tight">{s.text}</div>}
              {s.why && <div className="mt-0.5 font-hand text-xl text-muted">{s.why}</div>}
            </div>
            <div className="pointer-events-auto absolute -right-2 top-1 hidden translate-x-full gap-1 group-hover:flex group-focus-within:flex" data-ui>
              <button className="flex items-center gap-1 rounded-lg border border-hairline bg-surface px-2 py-1 text-xs font-medium text-ink shadow-md hover:bg-surface-2" onClick={() => actions.whyStep?.(o.id, i)}>
                <HelpCircle className="size-3.5" /> Why this step?
              </button>
              <button className="flex items-center gap-1 rounded-lg border border-hairline bg-surface px-2 py-1 text-xs font-medium text-ink shadow-md hover:bg-surface-2" onClick={() => actions.explainStep?.(o.id, i)}>
                <RefreshCw className="size-3.5" /> Explain differently
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
const gen = rough.generator();

function RoughPaths({ drawables, color, width, reveal, fill, seedDelay = 0 }: { drawables: any[]; color: string; width: number; reveal?: Reveal; fill?: string; seedDelay?: number }) {
  const { style, active } = revealVars(reveal);
  const paths = drawables.flatMap((dr) => gen.toPaths(dr));
  return (
    <>
      {paths.map((p, i) => (
        <path
          key={i}
          d={p.d}
          pathLength={1}
          fill={p.fill && p.fill !== "none" ? fill ?? "none" : "none"}
          fillOpacity={0.14}
          stroke={color}
          strokeWidth={width}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={active ? "draw-path" : undefined}
          style={active ? { ...style, ["--delay" as any]: `calc(${style["--delay" as keyof CSSProperties]} + ${seedDelay}ms)` } : undefined}
        />
      ))}
    </>
  );
}

function arrowHead(x1: number, y1: number, x2: number, y2: number, size = 14) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const p1 = [x2 - size * Math.cos(a - 0.45), y2 - size * Math.sin(a - 0.45)];
  const p2 = [x2 - size * Math.cos(a + 0.45), y2 - size * Math.sin(a + 0.45)];
  return `M${p1[0]},${p1[1]} L${x2},${y2} L${p2[0]},${p2[1]}`;
}

function bracePath(x1: number, y1: number, x2: number, y2: number, depth = 16) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const a = Math.atan2(y2 - y1, x2 - x1);
  const ux = Math.cos(a),
    uy = Math.sin(a);
  const nx = -uy * depth,
    ny = ux * depth; // normal
  const mx = x1 + (ux * len) / 2,
    my = y1 + (uy * len) / 2;
  const q = len / 4;
  return `M${x1},${y1} Q${x1 + nx * 0.9},${y1 + ny * 0.9} ${x1 + ux * q + nx * 0.5},${y1 + uy * q + ny * 0.5} T${mx + nx},${my + ny} M${mx + nx},${my + ny} Q${mx - ux * 4 + nx * 0.6},${my - uy * 4 + ny * 0.6} ${x2 - ux * q + nx * 0.5},${y2 - uy * q + ny * 0.5} T${x2},${y2}`;
}

function ShapeObj({ o, reveal }: { o: BoardObject<"shape">; reveal?: Reveal }) {
  const d = o.data;
  const color = d.color ?? (o.author === "tutor" ? TUTOR : "var(--student-ink)");
  const sw = d.strokeWidth ?? 2.6;
  const pad = 24;
  const b = o.bbox;
  const seed = hashSeed(o.id);
  const opts = { roughness: d.rough === false ? 0 : 1.05, bowing: 1, seed, strokeWidth: sw, fill: d.fill ? "x" : undefined, fillStyle: "solid" as const };
  const L = (x: number, y: number) => [x - b.x + pad, y - b.y + pad] as const;
  const { style, active } = revealVars(reveal);
  let drawables: any[] = [];
  let extra: React.ReactNode = null;
  let labelPos: [number, number] = [b.w / 2 + pad, b.h / 2 + pad];
  const w = b.w,
    h = b.h;
  switch (d.shape) {
    case "rect":
      drawables = [gen.rectangle(pad, pad, w, h, opts)];
      break;
    case "circle":
    case "ellipse":
      drawables = [gen.ellipse(pad + w / 2, pad + h / 2, w, d.shape === "circle" ? w : h, opts)];
      break;
    case "triangle":
      drawables = [gen.polygon([[pad + w / 2, pad], [pad + w, pad + h], [pad, pad + h]], opts)];
      break;
    case "polygon":
      drawables = [gen.polygon((d.points ?? []).map(([x, y]) => [...L(x, y)] as [number, number]), opts)];
      break;
    case "line":
    case "arrow": {
      const [x1, y1] = L(...(d.from ?? [b.x, b.y]));
      const [x2, y2] = L(...(d.to ?? [b.x + w, b.y + h]));
      drawables = [gen.line(x1, y1, x2, y2, opts)];
      if (d.shape === "arrow") extra = <path d={arrowHead(x1, y1, x2, y2)} fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" pathLength={1} className={active ? "draw-path" : undefined} style={active ? { ...style, ["--delay" as any]: `calc(${style["--delay" as keyof CSSProperties]} + ${(reveal?.duration ?? 0) * 0.7}ms)`, ["--dur" as any]: "220ms" } : undefined} />;
      labelPos = [(x1 + x2) / 2, (y1 + y2) / 2 - 14];
      break;
    }
    case "curved_arrow": {
      const [x1, y1] = L(...(d.from ?? [b.x, b.y]));
      const [x2, y2] = L(...(d.to ?? [b.x + w, b.y + h]));
      const cx = (x1 + x2) / 2 - (y2 - y1) * 0.35,
        cy = (y1 + y2) / 2 + (x2 - x1) * 0.35;
      drawables = [gen.curve([[x1, y1], [cx, cy], [x2, y2]], opts)];
      extra = <path d={arrowHead(cx, cy, x2, y2)} fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" />;
      labelPos = [cx, cy];
      break;
    }
    case "brace": {
      const [x1, y1] = L(...(d.from ?? [b.x, b.y]));
      const [x2, y2] = L(...(d.to ?? [b.x + w, b.y]));
      extra = <path d={bracePath(x1, y1, x2, y2)} fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" pathLength={1} className={active ? "draw-path" : undefined} style={style} />;
      const a = Math.atan2(y2 - y1, x2 - x1);
      labelPos = [(x1 + x2) / 2 - Math.sin(a) * 40, (y1 + y2) / 2 + Math.cos(a) * 40];
      break;
    }
  }
  return (
    <svg style={{ position: "absolute", left: b.x - pad, top: b.y - pad, overflow: "visible" }} width={w + pad * 2} height={h + pad * 2}>
      <RoughPaths drawables={drawables} color={color} width={sw} reveal={reveal} fill={d.fill ? (d.fill === "auto" ? color : d.fill) : undefined} />
      {extra}
      {d.label && (
        <text x={labelPos[0]} y={labelPos[1]} textAnchor="middle" dominantBaseline="middle" fill={color} className={cn("font-hand", active && "fade-in")} style={{ fontSize: 24, fontWeight: 600, ...(active ? { ["--delay" as any]: `calc(${style["--delay" as keyof CSSProperties]} + ${(reveal?.duration ?? 0) * 0.8}ms)` } : {}) }}>
          {d.label}
        </text>
      )}
    </svg>
  );
}

function smoothPath(pts: [number, number][], closed?: boolean) {
  if (pts.length < 2) return "";
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2,
      my = (pts[i][1] + pts[i + 1][1]) / 2;
    d += ` Q${pts[i][0]},${pts[i][1]} ${mx},${my}`;
  }
  const l = pts[pts.length - 1];
  d += ` L${l[0]},${l[1]}`;
  return closed ? d + " Z" : d;
}

function FreehandObj({ o, reveal }: { o: BoardObject<"freehand">; reveal?: Reveal }) {
  const d = o.data;
  const color = d.color ?? TUTOR;
  const { style, active } = revealVars(reveal);
  const n = d.paths.length;
  const dur = reveal?.duration ?? 0;
  const elapsed = reveal ? performance.now() - reveal.start : 0;
  return (
    <svg style={{ position: "absolute", left: o.bbox.x, top: o.bbox.y, overflow: "visible" }} width={o.bbox.w} height={o.bbox.h}>
      {d.paths.map((p, i) => (
        <path key={i} d={smoothPath(p, d.closed)} fill="none" stroke={color} strokeWidth={d.width ?? 3} strokeLinecap="round" strokeLinejoin="round" pathLength={1} className={active ? "draw-path" : undefined} style={active ? { ["--dur" as any]: `${dur / n}ms`, ["--delay" as any]: `${(i * dur) / n - elapsed}ms` } : undefined} />
      ))}
      {d.label && (
        <text x={o.bbox.w / 2} y={o.bbox.h - 6} textAnchor="middle" fill={color} className={cn("font-hand", active && "fade-in")} style={{ fontSize: 24, fontWeight: 600, ...(active ? style : {}) }}>
          {d.label}
        </text>
      )}
    </svg>
  );
}

// ---------------------------------------------------------------------------
const parser = new Parser();
function compile(expr: string) {
  try {
    const e = parser.parse(expr.replace(/\*\*/g, "^").replace(/π/g, "PI").replace(/\bpi\b/gi, "PI").replace(/\bln\(/g, "log(").replace(/\be\^/g, "E^"));
    return (x: number, vars: Record<string, number> = {}) => {
      try {
        const v = e.evaluate({ x, PI: Math.PI, E: Math.E, ...vars } as any);
        return typeof v === "number" && Number.isFinite(v) ? v : NaN;
      } catch {
        return NaN;
      }
    };
  } catch {
    return () => NaN;
  }
}

function niceStep(range: number) {
  const raw = range / 8;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p;
}

function GraphObj({ o, reveal }: { o: BoardObject<"graph">; reveal?: Reveal }) {
  const d = o.data;
  const W = o.bbox.w,
    H = o.bbox.h;
  const pad = 30;
  const [x0, x1] = d.xRange;
  const [y0, y1] = d.yRange;
  const sx = (x: number) => pad + ((x - x0) / (x1 - x0)) * (W - pad * 2);
  const sy = (y: number) => H - pad - ((y - y0) / (y1 - y0)) * (H - pad * 2);
  const { style, active } = revealVars(reveal);
  const dur = reveal?.duration ?? 0;
  const elapsed = reveal ? performance.now() - reveal.start : 0;
  const [param, setParam] = useState<number | null>(d.animate ? d.animate.from : null);

  useEffect(() => {
    if (!d.animate) return;
    let raf = 0;
    const start = performance.now() + Math.max(0, dur - elapsed);
    const secs = (d.animate.seconds ?? 4) * 1000;
    const tick = () => {
      const t = (performance.now() - start) / secs;
      if (t >= 0) {
        const ping = t % 2 < 1 ? t % 1 : 1 - (t % 1);
        setParam(d.animate!.from + (d.animate!.to - d.animate!.from) * ping);
      }
      if (t < 6) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.id]);

  const vars = d.animate && param !== null ? { [d.animate.param]: param } : {};
  const fnPaths = d.functions.map((f) => {
    const fn = compile(f.expr);
    let path = "";
    let pen = false;
    let prev = NaN;
    const N = 260;
    for (let i = 0; i <= N; i++) {
      const x = x0 + ((x1 - x0) * i) / N;
      const y = fn(x, vars);
      const bad = !Number.isFinite(y) || y < y0 - (y1 - y0) * 2 || y > y1 + (y1 - y0) * 2 || (Number.isFinite(prev) && Math.abs(y - prev) > (y1 - y0) * 1.5);
      if (bad) {
        pen = false;
      } else {
        path += `${pen ? "L" : "M"}${sx(x).toFixed(1)},${sy(Math.max(y0 - (y1 - y0), Math.min(y1 + (y1 - y0), y))).toFixed(1)}`;
        pen = true;
      }
      prev = y;
    }
    return path;
  });
  const xs = niceStep(x1 - x0),
    ys = niceStep(y1 - y0);
  const ticksX: number[] = [];
  for (let v = Math.ceil(x0 / xs) * xs; v <= x1 + 1e-9; v += xs) ticksX.push(+v.toFixed(10));
  const ticksY: number[] = [];
  for (let v = Math.ceil(y0 / ys) * ys; v <= y1 + 1e-9; v += ys) ticksY.push(+v.toFixed(10));
  const ax = Math.min(Math.max(0, x0), x1),
    ay = Math.min(Math.max(0, y0), y1);
  const at = (frac: number) => (active ? { ["--delay" as any]: `${dur * frac - elapsed}ms` } : undefined);
  const axisColor = "color-mix(in oklab, var(--ink) 55%, transparent)";

  return (
    <svg style={{ position: "absolute", left: o.bbox.x, top: o.bbox.y, overflow: "visible" }} width={W} height={H} className="font-sans">
      <defs>
        <clipPath id={`clip-${o.id}`}>
          <rect x={pad} y={pad - 4} width={W - pad * 2} height={H - pad * 2 + 8} />
        </clipPath>
      </defs>
      <g className={active ? "fade-in" : undefined} style={at(0)}>
        {ticksX.map((v) => (
          <line key={"gx" + v} x1={sx(v)} x2={sx(v)} y1={pad} y2={H - pad} stroke="var(--board-grid)" />
        ))}
        {ticksY.map((v) => (
          <line key={"gy" + v} y1={sy(v)} y2={sy(v)} x1={pad} x2={W - pad} stroke="var(--board-grid)" />
        ))}
      </g>
      <path d={`M${pad - 6},${sy(ay)} L${W - pad + 10},${sy(ay)}`} stroke={axisColor} strokeWidth={1.6} pathLength={1} className={active ? "draw-path" : undefined} style={active ? { ["--dur" as any]: `${dur * 0.2}ms`, ...at(0) } : undefined} />
      <path d={`M${sx(ax)},${H - pad + 6} L${sx(ax)},${pad - 10}`} stroke={axisColor} strokeWidth={1.6} pathLength={1} className={active ? "draw-path" : undefined} style={active ? { ["--dur" as any]: `${dur * 0.2}ms`, ...at(0.05) } : undefined} />
      <path d={arrowHead(0, sy(ay), W - pad + 10, sy(ay), 8)} stroke={axisColor} fill="none" strokeWidth={1.6} />
      <path d={arrowHead(sx(ax), H, sx(ax), pad - 10, 8)} stroke={axisColor} fill="none" strokeWidth={1.6} />
      <g className={active ? "fade-in" : undefined} style={at(0.15)} fill="var(--muted)" fontSize={11}>
        {ticksX.filter((v) => v !== 0).map((v) => (
          <text key={"tx" + v} x={sx(v)} y={sy(ay) + 15} textAnchor="middle">
            {v}
          </text>
        ))}
        {ticksY.filter((v) => v !== 0).map((v) => (
          <text key={"ty" + v} x={sx(ax) - 6} y={sy(v) + 4} textAnchor="end">
            {v}
          </text>
        ))}
        {d.xLabel && <text x={W - pad + 12} y={sy(ay) - 8} textAnchor="end" className="font-hand" fontSize={20} fill="var(--ink)">{prettyLabel(d.xLabel)}</text>}
        {d.yLabel && <text x={sx(ax) + 8} y={pad - 12} className="font-hand" fontSize={20} fill="var(--ink)">{prettyLabel(d.yLabel)}</text>}
      </g>
      <g clipPath={`url(#clip-${o.id})`}>
        {d.shade?.map((s, i) => {
          const f = compile(s.expr),
            g = s.lower ? compile(s.lower) : () => 0;
          const N = 80;
          let top = "",
            bot = "";
          for (let k = 0; k <= N; k++) {
            const x = s.from + ((s.to - s.from) * k) / N;
            top += `${k ? "L" : "M"}${sx(x)},${sy(f(x, vars) || 0)}`;
            const xb = s.to - ((s.to - s.from) * k) / N;
            bot += `L${sx(xb)},${sy(g(xb, vars) || 0)}`;
          }
          return <path key={"sh" + i} d={top + bot + "Z"} fill={s.color ?? "var(--accent)"} fillOpacity={0.16} className={active ? "fade-in" : undefined} style={at(0.75)} />;
        })}
        {fnPaths.map((p, i) => (
          <path key={"f" + i} d={p} fill="none" stroke={d.functions[i].color ?? SERIES[i % SERIES.length]} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={d.functions[i].dashed && !active ? "8 7" : undefined} pathLength={active ? 1 : undefined} className={active ? "draw-path" : undefined} style={active ? { ["--dur" as any]: `${dur * 0.45}ms`, ...at(0.22 + i * 0.12) } : undefined} />
        ))}
        {d.asymptotes?.map((a, i) =>
          a.x !== undefined ? <line key={"ax" + i} x1={sx(a.x)} x2={sx(a.x)} y1={pad} y2={H - pad} stroke="#E5484D" strokeDasharray="6 6" strokeWidth={1.6} className={active ? "fade-in" : undefined} style={at(0.7)} /> : <line key={"ay" + i} y1={sy(a.y!)} y2={sy(a.y!)} x1={pad} x2={W - pad} stroke="#E5484D" strokeDasharray="6 6" strokeWidth={1.6} className={active ? "fade-in" : undefined} style={at(0.7)} />,
        )}
        {d.tangents?.map((t, i) => {
          const f = compile(t.expr);
          const h = 1e-4;
          const m = (f(t.at + h, vars) - f(t.at - h, vars)) / (2 * h);
          const y = f(t.at, vars);
          return <line key={"tg" + i} x1={sx(x0)} y1={sy(y + m * (x0 - t.at))} x2={sx(x1)} y2={sy(y + m * (x1 - t.at))} stroke={t.color ?? "#E5484D"} strokeWidth={2.2} className={active ? "fade-in" : undefined} style={at(0.8)} />;
        })}
      </g>
      {d.points?.map((p, i) => (
        <g key={"p" + i} className={active ? "pop-in" : undefined} style={{ transformOrigin: `${sx(p.x)}px ${sy(p.y)}px`, ...(at(0.85) ?? {}) }}>
          <circle cx={sx(p.x)} cy={sy(p.y)} r={5} fill={p.color ?? "#E5484D"} />
          {p.label && (
            <text x={sx(p.x) + 9} y={sy(p.y) - 9} className="font-hand" fontSize={20} fontWeight={600} fill={p.color ?? "#E5484D"}>
              {prettyLabel(p.label)}
            </text>
          )}
        </g>
      ))}
      {d.functions.map((f, i) =>
        f.label ? (
          <text key={"l" + i} x={W - pad - 4} y={pad + 18 + i * 24} textAnchor="end" className={cn("font-hand", active && "fade-in")} style={at(0.6)} fontSize={22} fontWeight={600} fill={f.color ?? SERIES[i % SERIES.length]}>
            {prettyLabel(f.label)}
          </text>
        ) : null,
      )}
      {d.animate && param !== null && (
        <text x={pad + 6} y={pad + 4} fontSize={13} fill="var(--muted)">
          {d.animate.param} = {param.toFixed(2)}
        </text>
      )}
      {active && <rect width={0} height={0} style={style} />}
    </svg>
  );
}

function NumberLineObj({ o, reveal }: { o: BoardObject<"numberline">; reveal?: Reveal }) {
  const d = o.data;
  const W = o.bbox.w;
  const pad = 26;
  const sx = (v: number) => pad + ((v - d.min) / (d.max - d.min)) * (W - pad * 2);
  const step = d.step ?? niceStep(d.max - d.min);
  const ticks: number[] = [];
  for (let v = Math.ceil(d.min / step) * step; v <= d.max + 1e-9; v += step) ticks.push(+v.toFixed(8));
  const { style, active } = revealVars(reveal);
  const dur = reveal?.duration ?? 0;
  const elapsed = reveal ? performance.now() - reveal.start : 0;
  const at = (f: number) => (active ? { ["--delay" as any]: `${dur * f - elapsed}ms` } : undefined);
  const y = 34;
  return (
    <svg style={{ position: "absolute", left: o.bbox.x, top: o.bbox.y, overflow: "visible" }} width={W} height={80}>
      <path d={`M${pad - 14},${y} L${W - pad + 14},${y}`} stroke={TUTOR} strokeWidth={2.4} pathLength={1} className={active ? "draw-path" : undefined} style={active ? { ...style, ["--dur" as any]: `${dur * 0.35}ms` } : undefined} />
      <path d={arrowHead(0, y, W - pad + 16, y, 9)} stroke={TUTOR} strokeWidth={2.4} fill="none" />
      <path d={arrowHead(W, y, pad - 16, y, 9)} stroke={TUTOR} strokeWidth={2.4} fill="none" />
      <g className={active ? "fade-in" : undefined} style={at(0.3)}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={sx(v)} x2={sx(v)} y1={y - 7} y2={y + 7} stroke={TUTOR} strokeWidth={1.8} />
            <text x={sx(v)} y={y + 26} textAnchor="middle" className="font-hand" fontSize={20} fill="var(--ink)">
              {v}
            </text>
          </g>
        ))}
      </g>
      {d.intervals?.map((iv, i) => (
        <g key={"iv" + i} className={active ? "fade-in" : undefined} style={at(0.55)}>
          <line x1={sx(iv.from)} x2={sx(iv.to)} y1={y} y2={y} stroke={iv.color ?? "#E5484D"} strokeWidth={6} strokeLinecap="round" strokeOpacity={0.85} />
          <circle cx={sx(iv.from)} cy={y} r={6} fill={iv.openFrom ? "var(--board)" : iv.color ?? "#E5484D"} stroke={iv.color ?? "#E5484D"} strokeWidth={2.4} />
          <circle cx={sx(iv.to)} cy={y} r={6} fill={iv.openTo ? "var(--board)" : iv.color ?? "#E5484D"} stroke={iv.color ?? "#E5484D"} strokeWidth={2.4} />
        </g>
      ))}
      {d.points?.map((p, i) => (
        <g key={"pt" + i} className={active ? "pop-in" : undefined} style={{ transformOrigin: `${sx(p.value)}px ${y}px`, ...(at(0.75) ?? {}) }}>
          <circle cx={sx(p.value)} cy={y} r={6.5} fill={p.open ? "var(--board)" : p.color ?? "#E5484D"} stroke={p.color ?? "#E5484D"} strokeWidth={2.6} />
          {p.label && (
            <text x={sx(p.value)} y={y - 14} textAnchor="middle" className="font-hand" fontWeight={600} fontSize={20} fill={p.color ?? "#E5484D"}>
              {p.label}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

function TableObj({ o, reveal }: { o: BoardObject<"table">; reveal?: Reveal }) {
  const d = o.data;
  const ref = useMeasure(o, o.author === "tutor");
  const { active } = revealVars(reveal);
  const dur = reveal?.duration ?? 0;
  const elapsed = reveal ? performance.now() - reveal.start : 0;
  const rows = (d.headers ? 1 : 0) + d.rows.length;
  const rowVars = (i: number) => (active ? { ["--dur" as any]: `${(dur / rows) * 1.2}ms`, ["--delay" as any]: `${(i * dur) / rows - elapsed}ms` } : undefined);
  const hl = (r: number, c: number) => d.highlight?.some(([a, b]) => a === r && b === c);
  return (
    <div ref={ref} style={{ ...box(o, false), color: TUTOR }} className="font-hand text-[24px] font-semibold">
      <table className="border-collapse">
        {d.headers && (
          <thead>
            <tr className={active ? "reveal-write" : undefined} style={rowVars(0)}>
              {d.headers.map((h, i) => (
                <th key={i} className="border-b-2 border-[color-mix(in_oklab,var(--tutor-ink)_45%,transparent)] px-4 py-1.5 text-left">
                  <Mixed text={h} />
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {d.rows.map((r, ri) => (
            <tr key={ri} className={active ? "reveal-write" : undefined} style={rowVars(ri + (d.headers ? 1 : 0))}>
              {r.map((c, ci) => (
                <td key={ci} className={cn("border-b border-[color-mix(in_oklab,var(--tutor-ink)_18%,transparent)] px-4 py-1.5", ci > 0 && "border-l", hl(ri, ci) && "bg-[color-mix(in_oklab,var(--accent)_14%,transparent)]")}>
                  <Mixed text={c} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function VennObj({ o, reveal }: { o: BoardObject<"venn">; reveal?: Reveal }) {
  const d = o.data;
  const three = d.sets.length === 3;
  const W = o.bbox.w,
    H = o.bbox.h;
  const r = three ? 105 : 115;
  const centers: [number, number][] = three
    ? [
        [W / 2 - 62, 150],
        [W / 2 + 62, 150],
        [W / 2, 255],
      ]
    : [
        [W / 2 - 72, H / 2 + 8],
        [W / 2 + 72, H / 2 + 8],
      ];
  const colors = ["#3B6FD8", "#E5484D", "#30A46C"];
  const seed = hashSeed(o.id);
  const { active } = revealVars(reveal);
  const dur = reveal?.duration ?? 0;
  const elapsed = reveal ? performance.now() - reveal.start : 0;
  const at = (f: number) => (active ? { ["--delay" as any]: `${dur * f - elapsed}ms` } : undefined);
  return (
    <svg style={{ position: "absolute", left: o.bbox.x, top: o.bbox.y, overflow: "visible" }} width={W} height={H}>
      {d.title && (
        <text x={W / 2} y={18} textAnchor="middle" className="font-hand" fontSize={24} fontWeight={600} fill={TUTOR}>
          {d.title}
        </text>
      )}
      {d.sets.map((s, i) => {
        const [cx, cy] = centers[i];
        const paths = gen.toPaths(gen.ellipse(cx, cy, r * 2, r * 2, { seed: seed + i, roughness: 0.9, fill: "x", fillStyle: "solid" }));
        const lx = three ? (i === 0 ? cx - r * 0.55 : i === 1 ? cx + r * 0.55 : cx) : i === 0 ? cx - r * 0.95 : cx + r * 0.95;
        const ly = three ? (i === 2 ? cy + r + 22 : cy - r - 10) : cy - r - 10;
        return (
          <g key={i}>
            {paths.map((p, k) => (
              <path key={k} d={p.d} fill={p.fill && p.fill !== "none" ? colors[i] : "none"} fillOpacity={0.09} stroke={colors[i]} strokeWidth={2.4} pathLength={1} className={active ? "draw-path" : undefined} style={active ? { ["--dur" as any]: `${dur * 0.3}ms`, ...at(i * 0.18) } : undefined} />
            ))}
            <text x={lx} y={ly} textAnchor="middle" className={cn("font-hand", active && "fade-in")} style={at(0.5)} fontSize={24} fontWeight={700} fill={colors[i]}>
              {s.label}
            </text>
            {(s.items ?? []).map((it, k) => {
              const ix = three ? (i === 0 ? cx - r * 0.45 : i === 1 ? cx + r * 0.45 : cx) : i === 0 ? cx - r * 0.5 : cx + r * 0.5;
              const iy = (three && i === 2 ? cy + r * 0.35 : cy - r * 0.25) + k * 24 - ((s.items!.length - 1) * 12) / 2;
              return (
                <text key={k} x={ix} y={iy} textAnchor="middle" className={cn("font-hand", active && "fade-in")} style={at(0.6 + k * 0.03)} fontSize={20} fill="var(--ink)">
                  {it}
                </text>
              );
            })}
          </g>
        );
      })}
      {(d.intersection ?? []).map((it, k) => (
        <text key={"i" + k} x={W / 2} y={(three ? 185 : H / 2 + 8) + k * 22 - (((d.intersection?.length ?? 1) - 1) * 11)} textAnchor="middle" className={cn("font-hand", active && "fade-in")} style={at(0.75)} fontSize={19} fontWeight={600} fill="var(--ink)">
          {it}
        </text>
      ))}
    </svg>
  );
}

function layoutTree(root: TreeNode) {
  const nodes: { label: string; x: number; y: number; px?: number; py?: number }[] = [];
  let leaf = 0;
  const walk = (n: TreeNode, depth: number, parent?: { x: number; y: number }): number => {
    let x: number;
    if (!n.children?.length) x = leaf++ * 130 + 65;
    else {
      const xs = n.children.map((c) => walk(c, depth + 1, undefined));
      x = (xs[0] + xs[xs.length - 1]) / 2;
    }
    nodes.push({ label: n.label, x, y: depth * 90 + 26 });
    return x;
  };
  walk(root, 0);
  // second pass for edges
  const edges: [number, number, number, number][] = [];
  const pos = new Map<TreeNode, { x: number; y: number }>();
  let i = 0;
  const assign = (n: TreeNode) => {
    n.children?.forEach(assign);
    pos.set(n, nodes[i++]);
  };
  assign(root);
  const link = (n: TreeNode) =>
    n.children?.forEach((c) => {
      const a = pos.get(n)!,
        b = pos.get(c)!;
      edges.push([a.x, a.y + 16, b.x, b.y - 16]);
      link(c);
    });
  link(root);
  return { nodes, edges };
}

function TreeObj({ o, reveal }: { o: BoardObject<"tree">; reveal?: Reveal }) {
  const { nodes, edges } = useMemo(() => layoutTree(o.data.root ?? { label: "?" }), [o.data.root]);
  const { active } = revealVars(reveal);
  const dur = reveal?.duration ?? 0;
  const elapsed = reveal ? performance.now() - reveal.start : 0;
  const maxY = Math.max(...nodes.map((n) => n.y), 1);
  const at = (y: number) => (active ? { ["--delay" as any]: `${(y / maxY) * dur * 0.85 - elapsed}ms` } : undefined);
  return (
    <svg style={{ position: "absolute", left: o.bbox.x, top: o.bbox.y, overflow: "visible" }} width={o.bbox.w} height={o.bbox.h}>
      {edges.map(([x1, y1, x2, y2], i) => (
        <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={TUTOR} strokeWidth={2} pathLength={1} className={active ? "draw-path" : undefined} style={active ? { ["--dur" as any]: "300ms", ...at(y1) } : undefined} />
      ))}
      {nodes.map((n, i) => (
        <g key={i} className={active ? "fade-in" : undefined} style={at(n.y)}>
          <rect x={n.x - 56} y={n.y - 16} width={112} height={32} rx={10} fill="var(--board)" stroke="color-mix(in oklab, var(--tutor-ink) 35%, transparent)" />
          <text x={n.x} y={n.y + 6} textAnchor="middle" className="font-hand" fontSize={20} fontWeight={600} fill={TUTOR}>
            {n.label.length > 14 ? n.label.slice(0, 13) + "…" : n.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

function FlowObj({ o, reveal }: { o: BoardObject<"flowchart">; reveal?: Reveal }) {
  const d = o.data;
  const right = d.direction === "right";
  const pos = useMemo(() => {
    // layer nodes by longest path from the first node
    const level = new Map<string, number>();
    const first = d.nodes[0]?.id;
    if (first) level.set(first, 0);
    for (let k = 0; k < d.nodes.length; k++)
      for (const e of d.edges) {
        const l = level.get(e.from);
        if (l !== undefined && (level.get(e.to) ?? -1) < l + 1 && l + 1 < d.nodes.length) level.set(e.to, l + 1);
      }
    d.nodes.forEach((n, i) => !level.has(n.id) && level.set(n.id, i));
    const lanes = new Map<number, number>();
    const m = new Map<string, { x: number; y: number }>();
    for (const n of d.nodes) {
      const l = level.get(n.id)!;
      const lane = lanes.get(l) ?? 0;
      lanes.set(l, lane + 1);
      m.set(n.id, right ? { x: 90 + l * 190, y: 50 + lane * 90 } : { x: 120 + lane * 230, y: 40 + l * 100 });
    }
    return m;
  }, [d.nodes, d.edges, right]);
  const { active } = revealVars(reveal);
  const dur = reveal?.duration ?? 0;
  const elapsed = reveal ? performance.now() - reveal.start : 0;
  const n = d.nodes.length;
  const idx = new Map(d.nodes.map((x, i) => [x.id, i]));
  const at = (i: number) => (active ? { ["--delay" as any]: `${(i / n) * dur * 0.9 - elapsed}ms` } : undefined);
  return (
    <svg style={{ position: "absolute", left: o.bbox.x, top: o.bbox.y, overflow: "visible" }} width={o.bbox.w} height={o.bbox.h}>
      {d.edges.map((e, i) => {
        const a = pos.get(e.from),
          b = pos.get(e.to);
        if (!a || !b) return null;
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        const sx = a.x + Math.cos(ang) * (right ? 78 : 30),
          sy = a.y + Math.sin(ang) * (right ? 30 : 26);
        const ex = b.x - Math.cos(ang) * (right ? 80 : 30),
          ey = b.y - Math.sin(ang) * (right ? 30 : 28);
        return (
          <g key={i} className={active ? "fade-in" : undefined} style={at(idx.get(e.to) ?? 0)}>
            <line x1={sx} y1={sy} x2={ex} y2={ey} stroke={TUTOR} strokeWidth={2} />
            <path d={arrowHead(sx, sy, ex, ey, 10)} stroke={TUTOR} strokeWidth={2} fill="none" />
            {e.label && (
              <text x={(sx + ex) / 2 + 8} y={(sy + ey) / 2} className="font-hand" fontSize={18} fill="var(--muted)">
                {e.label}
              </text>
            )}
          </g>
        );
      })}
      {d.nodes.map((nd, i) => {
        const p = pos.get(nd.id)!;
        const shape =
          nd.kind === "decision" ? (
            <path d={`M${p.x},${p.y - 34} L${p.x + 80},${p.y} L${p.x},${p.y + 34} L${p.x - 80},${p.y} Z`} fill="var(--board)" stroke={TUTOR} strokeWidth={2} />
          ) : (
            <rect x={p.x - 80} y={p.y - 26} width={160} height={52} rx={nd.kind === "start" || nd.kind === "end" ? 26 : 10} fill="var(--board)" stroke={TUTOR} strokeWidth={2} />
          );
        return (
          <g key={nd.id} className={active ? "fade-in" : undefined} style={at(i)}>
            {shape}
            <text x={p.x} y={p.y + 6} textAnchor="middle" className="font-hand" fontSize={19} fontWeight={600} fill={TUTOR}>
              {nd.label.length > 20 ? nd.label.slice(0, 19) + "…" : nd.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function TimelineObj({ o, reveal }: { o: BoardObject<"timeline">; reveal?: Reveal }) {
  const ev = o.data.events;
  const W = o.bbox.w;
  const y = 50;
  const { style, active } = revealVars(reveal);
  const dur = reveal?.duration ?? 0;
  const elapsed = reveal ? performance.now() - reveal.start : 0;
  const x = (i: number) => 40 + (i * (W - 80)) / Math.max(1, ev.length - 1);
  return (
    <svg style={{ position: "absolute", left: o.bbox.x, top: o.bbox.y, overflow: "visible" }} width={W} height={o.bbox.h}>
      <path d={`M20,${y} L${W - 20},${y}`} stroke={TUTOR} strokeWidth={2.6} strokeLinecap="round" pathLength={1} className={active ? "draw-path" : undefined} style={active ? { ...style, ["--dur" as any]: `${dur * 0.4}ms` } : undefined} />
      {ev.map((e, i) => (
        <g key={i} className={active ? "fade-in" : undefined} style={active ? { ["--delay" as any]: `${dur * 0.3 + (i * dur * 0.6) / ev.length - elapsed}ms` } : undefined}>
          <circle cx={x(i)} cy={y} r={6} fill={TUTOR} />
          <text x={x(i)} y={y - 16} textAnchor="middle" className="font-hand" fontSize={21} fontWeight={700} fill={TUTOR}>
            {e.when}
          </text>
          <text x={x(i)} y={y + 30} textAnchor="middle" className="font-hand" fontSize={19} fill="var(--ink)">
            {e.label.length > 18 ? e.label.slice(0, 17) + "…" : e.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

function MoleculeObj({ o, reveal }: { o: BoardObject<"molecule">; reveal?: Reveal }) {
  const ref = useRef<SVGSVGElement>(null);
  const [err, setErr] = useState(false);
  const dark = typeof document !== "undefined" && document.documentElement.classList.contains("dark");
  const { style, active } = revealVars(reveal);
  useEffect(() => {
    let cancelled = false;
    import("smiles-drawer").then((mod: any) => {
      const SD = mod.default ?? mod;
      if (cancelled || !ref.current) return;
      try {
        SD.parse(
          o.data.smiles,
          (tree: any) => {
            if (!ref.current) return;
            const drawer = new SD.SvgDrawer({ width: o.bbox.w, height: o.bbox.h - 26, bondThickness: 1.4, fontSizeLarge: 12, fontSizeSmall: 8, padding: 14 });
            drawer.draw(tree, ref.current, dark ? "dark" : "light");
          },
          () => setErr(true),
        );
      } catch {
        setErr(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [o.data.smiles, o.bbox.w, o.bbox.h, dark]);
  return (
    <div style={{ ...box(o), ...style }} className={cn(active && "reveal-write")}>
      {err ? <div className="font-hand text-xl text-danger">Couldn't draw {o.data.smiles}</div> : <svg ref={ref} width={o.bbox.w} height={o.bbox.h - 26} />}
      {o.data.name && <div className="text-center font-hand text-xl font-semibold" style={{ color: TUTOR }}>{o.data.name}</div>}
    </div>
  );
}

function CodeObj({ o, reveal }: { o: BoardObject<"code">; reveal?: Reveal }) {
  const ref = useMeasure(o, o.author === "tutor");
  const [html, setHtml] = useState<string | null>(null);
  const dark = typeof document !== "undefined" && document.documentElement.classList.contains("dark");
  const { style, active } = revealVars(reveal);
  useEffect(() => {
    let cancelled = false;
    import("shiki").then(async ({ codeToHtml }) => {
      try {
        const out = await codeToHtml(o.data.code, { lang: o.data.language.toLowerCase(), theme: dark ? "github-dark-dimmed" : "github-light" });
        if (!cancelled) setHtml(out);
      } catch {
        const out = await codeToHtml(o.data.code, { lang: "text", theme: dark ? "github-dark-dimmed" : "github-light" });
        if (!cancelled) setHtml(out);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [o.data.code, o.data.language, dark]);
  return (
    <div ref={ref} style={{ ...box(o, false), minWidth: 220, maxWidth: 760 }} className="overflow-hidden rounded-2xl border border-hairline bg-surface shadow-md">
      <div className="flex items-center gap-2 border-b border-hairline px-4 py-2 text-xs text-muted">
        <span className="flex gap-1.5">
          <i className="size-2.5 rounded-full bg-[#ff5f57]" />
          <i className="size-2.5 rounded-full bg-[#febc2e]" />
          <i className="size-2.5 rounded-full bg-[#28c840]" />
        </span>
        <span className="ml-1 font-medium">{o.data.title ?? o.data.language}</span>
      </div>
      <div className={cn("px-4 py-3 text-[13.5px] leading-[1.55] [&_pre]:!bg-transparent", active && "reveal-write")} style={style}>
        {html ? <div dangerouslySetInnerHTML={{ __html: html }} /> : <pre className="font-mono text-ink">{o.data.code}</pre>}
      </div>
    </div>
  );
}

function StickyObj({ o }: { o: BoardObject<"sticky"> }) {
  const actions = useContext(BoardActionsContext);
  return (
    <div
      style={{ ...box(o), background: o.data.color ?? "#FFE9A8", transform: `rotate(${(hashSeed(o.id) % 5) - 2}deg)` }}
      className="pop-in rounded-md p-3 font-hand text-[22px] font-semibold leading-tight text-[#3a3320] shadow-[0_8px_18px_-8px_rgba(0,0,0,.35)]"
      onDoubleClick={() => actions.editObject?.(o.id)}
    >
      <div className="whitespace-pre-wrap break-words">{o.data.text || "Note"}</div>
    </div>
  );
}

function MarkObj({ o, reveal }: { o: BoardObject<"mark">; reveal?: Reveal }) {
  const d = o.data;
  const b = o.bbox;
  const { style, active } = revealVars(reveal);
  const seed = hashSeed(o.id);
  switch (d.mark) {
    case "check":
    case "cross": {
      const color = d.mark === "check" ? "var(--success)" : "var(--danger)";
      const path = d.mark === "check" ? "M6,22 L16,32 L36,8" : "M8,8 L32,32 M32,8 L8,32";
      return (
        <svg style={{ position: "absolute", left: b.x, top: b.y, overflow: "visible" }} width={40} height={40}>
          <path d={path} fill="none" stroke={color} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" pathLength={1} className={active ? "draw-path" : undefined} style={style} />
          {d.note && (
            <text x={46} y={26} className="font-hand" fontSize={22} fontWeight={700} fill={color}>
              {d.note}
            </text>
          )}
        </svg>
      );
    }
    case "look_here":
    case "circle": {
      const color = d.mark === "look_here" ? "var(--danger)" : d.color ?? TUTOR;
      const paths = gen.toPaths(gen.ellipse(b.w / 2 + 10, b.h / 2 + 10, b.w, b.h, { seed, roughness: 1.4, bowing: 2, strokeWidth: 3 }));
      return (
        <svg style={{ position: "absolute", left: b.x - 10, top: b.y - 10, overflow: "visible" }} width={b.w + 20} height={b.h + 20} className="pointer-events-none">
          {paths.map((p, i) => (
            <path key={i} d={p.d} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" pathLength={1} className={active ? "draw-path" : undefined} style={style} />
          ))}
          {d.note && (
            <text x={b.w + 26} y={b.h / 2 + 14} className={cn("font-hand", active && "fade-in")} style={style} fontSize={22} fontWeight={700} fill={color}>
              {d.note}
            </text>
          )}
        </svg>
      );
    }
    case "underline": {
      const color = d.color ?? "var(--danger)";
      const y = b.h - 2;
      const paths = gen.toPaths(gen.curve([[0, y], [b.w * 0.33, y + 3], [b.w * 0.66, y - 2], [b.w, y + 2]], { seed, roughness: 1, strokeWidth: 3 }));
      return (
        <svg style={{ position: "absolute", left: b.x, top: b.y, overflow: "visible" }} width={b.w} height={b.h + 8} className="pointer-events-none">
          {paths.map((p, i) => (
            <path key={i} d={p.d} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" pathLength={1} className={active ? "draw-path" : undefined} style={style} />
          ))}
        </svg>
      );
    }
    case "highlight":
      return <div style={{ ...box(o), background: `color-mix(in oklab, ${d.color ?? "var(--accent)"} 16%, transparent)`, boxShadow: `0 0 24px 4px color-mix(in oklab, ${d.color ?? "var(--accent)"} 22%, transparent)` }} className="glow-in pointer-events-none rounded-2xl" />;
    case "note":
      return (
        <div style={{ ...box(o, false), color: "var(--danger)", ...style }} className={cn("pointer-events-none whitespace-nowrap font-hand text-[24px] font-bold", active && "reveal-write")}>
          ← {d.note}
        </div>
      );
    default:
      return null;
  }
}

export function InkSvg({ o }: { o: BoardObject<"ink"> }) {
  const dark = typeof document !== "undefined" && document.documentElement.classList.contains("dark");
  const path = useMemo(() => outlineToSvgPath(outline(o.data)), [o.data]);
  return (
    <svg style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }} width={1} height={1} className="pointer-events-none">
      <path d={path} fill={resolveInkColor(o.data.color, dark)} fillOpacity={o.data.tool === "highlighter" ? 0.35 : 1} />
    </svg>
  );
}
