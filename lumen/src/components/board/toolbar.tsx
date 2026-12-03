"use client";
import { useState } from "react";
import { motion } from "framer-motion";
import { MousePointer2, Lasso, Hand, Pen, Highlighter, Eraser, Shapes, Type, Sigma, StickyNote, Wand2, Undo2, Redo2, Minus, MoveRight, Square, Circle, Triangle, Plus, Maximize, Map as MapIcon, Download, Trash2, Copy, ClipboardPaste, Layers2 } from "lucide-react";
import { useBoard, STUDENT_COLORS, type Tool } from "@/lib/client/board-store";
import { Popover, PopoverContent, PopoverTrigger, Tip } from "@/components/ui/misc";
import { cn } from "@/lib/utils";
import { exportBoard } from "@/lib/client/snapshot";

const SHAPES: { t: Tool; icon: any; label: string }[] = [
  { t: "line", icon: Minus, label: "Line" },
  { t: "arrow", icon: MoveRight, label: "Arrow" },
  { t: "rect", icon: Square, label: "Rectangle" },
  { t: "ellipse", icon: Circle, label: "Ellipse" },
  { t: "triangle", icon: Triangle, label: "Triangle" },
];

function ToolButton({ active, label, shortcut, onClick, children }: { active?: boolean; label: string; shortcut?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tip label={label} shortcut={shortcut} side="right">
      <button onClick={onClick} aria-label={label} aria-pressed={active} className={cn("relative grid size-9 place-items-center rounded-xl text-muted transition-all duration-150 hover:bg-surface-2 hover:text-ink [&_svg]:size-[18px]", active && "bg-accent-soft text-accent hover:bg-accent-soft hover:text-accent")}>
        {children}
      </button>
    </Tip>
  );
}

export function BoardToolbar({ hidden, title }: { hidden?: boolean; title: string }) {
  const tool = useBoard((s) => s.tool);
  const setTool = useBoard((s) => s.setTool);
  const penSize = useBoard((s) => s.penSize);
  const color = useBoard((s) => s.color);
  const canUndo = useBoard((s) => s.undoStack.length > 0);
  const canRedo = useBoard((s) => s.redoStack.length > 0);
  const selection = useBoard((s) => s.selection);
  const [shapeTool, setShapeTool] = useState<Tool>("arrow");
  const ShapeIcon = SHAPES.find((s) => s.t === shapeTool)?.icon ?? Shapes;
  const isShape = SHAPES.some((s) => s.t === tool);

  return (
    <motion.div data-ui initial={false} animate={{ opacity: hidden ? 0.15 : 1, x: hidden ? -6 : 0 }} transition={{ duration: 0.2 }} className="glass absolute left-3 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-0.5 rounded-2xl p-1.5 shadow-soft hover:!opacity-100" role="toolbar" aria-label="Drawing tools" aria-orientation="vertical">
      <ToolButton label="Select" shortcut="V" active={tool === "select"} onClick={() => setTool("select")}>
        <MousePointer2 />
      </ToolButton>
      <ToolButton label="Lasso select" shortcut="S" active={tool === "lasso"} onClick={() => setTool("lasso")}>
        <Lasso />
      </ToolButton>
      <ToolButton label="Pan (or hold Space / two fingers)" shortcut="Hold ␣" active={tool === "pan"} onClick={() => setTool("pan")}>
        <Hand />
      </ToolButton>
      <div className="my-1 h-px w-6 bg-hairline" />
      <ToolButton label="Pen" shortcut="P" active={tool === "pen"} onClick={() => setTool("pen")}>
        <Pen />
      </ToolButton>
      <ToolButton label="Highlighter" shortcut="H" active={tool === "highlighter"} onClick={() => setTool("highlighter")}>
        <Highlighter />
      </ToolButton>
      <Popover>
        <Tip label="Eraser (stroke or partial)" shortcut="E" side="right">
          <PopoverTrigger asChild>
            <button aria-label="Eraser" aria-pressed={tool.startsWith("eraser")} onClick={() => !tool.startsWith("eraser") && setTool("eraser")} className={cn("grid size-9 place-items-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-ink [&_svg]:size-[18px]", tool.startsWith("eraser") && "bg-accent-soft text-accent")}>
              <Eraser />
            </button>
          </PopoverTrigger>
        </Tip>
        <PopoverContent side="right" className="w-48 p-1.5">
          {(["eraser", "eraser_partial"] as Tool[]).map((t) => (
            <button key={t} onClick={() => setTool(t)} className={cn("flex w-full items-center rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-2", tool === t && "text-accent")}>
              {t === "eraser" ? "Erase whole strokes" : "Erase part of a stroke"}
            </button>
          ))}
          <div className="my-1 h-px bg-hairline" />
          <button onClick={() => useBoard.getState().clearMyInk()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-danger hover:bg-surface-2">
            <Trash2 className="size-4" /> Clear my ink on this page
          </button>
        </PopoverContent>
      </Popover>
      <Popover>
        <Tip label="Shapes (Shift to constrain)" side="right">
          <PopoverTrigger asChild>
            <button aria-label="Shapes" aria-pressed={isShape} onClick={() => !isShape && setTool(shapeTool)} className={cn("grid size-9 place-items-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-ink [&_svg]:size-[18px]", isShape && "bg-accent-soft text-accent")}>
              <ShapeIcon />
            </button>
          </PopoverTrigger>
        </Tip>
        <PopoverContent side="right" className="flex gap-1 p-1.5">
          {SHAPES.map((s) => (
            <Tip key={s.t} label={s.label}>
              <button
                aria-label={s.label}
                onClick={() => {
                  setShapeTool(s.t);
                  setTool(s.t);
                }}
                className={cn("grid size-9 place-items-center rounded-lg hover:bg-surface-2 [&_svg]:size-[18px]", tool === s.t && "bg-accent-soft text-accent")}
              >
                <s.icon />
              </button>
            </Tip>
          ))}
        </PopoverContent>
      </Popover>
      <ToolButton label="Text" shortcut="T" active={tool === "text"} onClick={() => setTool("text")}>
        <Type />
      </ToolButton>
      <ToolButton label="Math" shortcut="M" active={tool === "math"} onClick={() => setTool("math")}>
        <Sigma />
      </ToolButton>
      <ToolButton label="Sticky note" shortcut="N" active={tool === "sticky"} onClick={() => setTool("sticky")}>
        <StickyNote />
      </ToolButton>
      <ToolButton label="Laser pointer — point while you talk" shortcut="L" active={tool === "laser"} onClick={() => setTool("laser")}>
        <Wand2 />
      </ToolButton>
      <div className="my-1 h-px w-6 bg-hairline" />
      {/* pen size + color */}
      <Popover>
        <Tip label="Size & color" side="right">
          <PopoverTrigger asChild>
            <button aria-label="Pen size and color" className="grid size-9 place-items-center rounded-xl hover:bg-surface-2">
              <span className="rounded-full ring-2 ring-surface" style={{ width: [8, 12, 16][penSize], height: [8, 12, 16][penSize], background: color === "auto" ? "var(--student-ink)" : color }} />
            </button>
          </PopoverTrigger>
        </Tip>
        <PopoverContent side="right" className="w-[220px]">
          <div className="mb-2 text-xs font-medium text-muted">Thickness</div>
          <div className="mb-3 flex gap-1">
            {([0, 1, 2] as const).map((s) => (
              <button key={s} onClick={() => useBoard.setState({ penSize: s })} aria-label={["Fine", "Medium", "Bold"][s]} className={cn("grid h-9 flex-1 place-items-center rounded-lg hover:bg-surface-2", penSize === s && "bg-accent-soft")}>
                <span className="rounded-full bg-ink" style={{ width: [5, 8, 13][s], height: [5, 8, 13][s] }} />
              </button>
            ))}
          </div>
          <div className="mb-2 text-xs font-medium text-muted">Color</div>
          <div className="grid grid-cols-5 gap-2">
            {STUDENT_COLORS.map((c) => (
              <button key={c} onClick={() => useBoard.setState({ color: c })} aria-label={c === "auto" ? "Ink (auto)" : c} className={cn("size-8 rounded-full ring-offset-2 ring-offset-surface transition hover:scale-110", color === c && "ring-2 ring-accent")} style={{ background: c === "auto" ? "var(--student-ink)" : c }} />
            ))}
          </div>
        </PopoverContent>
      </Popover>
      <ToolButton label="Undo" shortcut="⌘Z" onClick={() => useBoard.getState().undo()}>
        <Undo2 className={cn(!canUndo && "opacity-40")} />
      </ToolButton>
      <ToolButton label="Redo" shortcut="⇧⌘Z" onClick={() => useBoard.getState().redo()}>
        <Redo2 className={cn(!canRedo && "opacity-40")} />
      </ToolButton>
      <Popover>
        <Tip label="More" side="right">
          <PopoverTrigger asChild>
            <button aria-label="More board actions" className="grid size-9 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink">
              <Layers2 className="size-[18px]" />
            </button>
          </PopoverTrigger>
        </Tip>
        <PopoverContent side="right" className="w-56 p-1.5 text-sm">
          <MenuItem icon={Maximize} onClick={() => useBoard.getState().zoomToFit()}>
            Zoom to fit
          </MenuItem>
          <MenuItem icon={MapIcon} onClick={() => useBoard.setState({ minimap: !useBoard.getState().minimap })}>
            Toggle minimap
          </MenuItem>
          <MenuItem icon={Copy} onClick={() => useBoard.getState().copy()} disabled={!selection.length}>
            Copy selection
          </MenuItem>
          <MenuItem icon={ClipboardPaste} onClick={() => useBoard.getState().paste()}>
            Paste
          </MenuItem>
          <div className="my-1 h-px bg-hairline" />
          <MenuItem icon={Download} onClick={() => exportBoard("png", title)}>
            Export page as PNG
          </MenuItem>
          <MenuItem icon={Download} onClick={() => exportBoard("pdf", title)}>
            Export page as PDF
          </MenuItem>
        </PopoverContent>
      </Popover>
    </motion.div>
  );
}

function MenuItem({ icon: Icon, children, onClick, disabled }: { icon: any; children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button disabled={disabled} onClick={onClick} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left hover:bg-surface-2 disabled:opacity-40">
      <Icon className="size-4 text-muted" />
      {children}
    </button>
  );
}

export function PageTabs() {
  const page = useBoard((s) => s.page);
  const pages = useBoard((s) => s.pages);
  return (
    <div data-ui className="glass absolute bottom-3 left-3 z-20 flex max-w-[40vw] items-center gap-0.5 overflow-x-auto rounded-xl p-1 shadow-soft scrollbar-thin" role="tablist" aria-label="Board pages">
      {Array.from({ length: pages }, (_, i) => (
        <button key={i} role="tab" aria-selected={page === i} onClick={() => useBoard.getState().setPage(i)} className={cn("whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition", page === i ? "bg-surface text-ink shadow-hair" : "text-muted hover:text-ink")}>
          Board {i + 1}
        </button>
      ))}
      <Tip label="New page">
        <button aria-label="New page" onClick={() => useBoard.getState().addPage()} className="grid size-6 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink">
          <Plus className="size-3.5" />
        </button>
      </Tip>
    </div>
  );
}

export function Minimap() {
  const show = useBoard((s) => s.minimap);
  const objects = useBoard((s) => s.objects);
  const page = useBoard((s) => s.page);
  const cam = useBoard((s) => s.camera);
  const vp = useBoard((s) => s.viewport);
  if (!show) return null;
  const objs = Object.values(objects).filter((o) => o.page === page);
  const view = { x: cam.x, y: cam.y, w: vp.w / cam.zoom, h: vp.h / cam.zoom };
  const all = [view, ...objs.map((o) => o.bbox)];
  const minX = Math.min(...all.map((b) => b.x)) - 50,
    minY = Math.min(...all.map((b) => b.y)) - 50;
  const maxX = Math.max(...all.map((b) => b.x + b.w)) + 50,
    maxY = Math.max(...all.map((b) => b.y + b.h)) + 50;
  const W = 180,
    H = 120;
  const s = Math.min(W / (maxX - minX), H / (maxY - minY));
  return (
    <div
      data-ui
      className="glass absolute bottom-3 right-3 z-20 overflow-hidden rounded-xl shadow-soft"
      style={{ width: W, height: H }}
      onPointerDown={(e) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const wx = (e.clientX - r.left) / s + minX,
          wy = (e.clientY - r.top) / s + minY;
        useBoard.getState().setCamera({ x: wx - view.w / 2, y: wy - view.h / 2 }, true);
      }}
      aria-label="Minimap"
    >
      <svg width={W} height={H}>
        {objs.map((o) => (
          <rect key={o.id} x={(o.bbox.x - minX) * s} y={(o.bbox.y - minY) * s} width={Math.max(1, o.bbox.w * s)} height={Math.max(1, o.bbox.h * s)} rx={1} fill={o.author === "tutor" ? "var(--tutor-ink)" : "var(--ink)"} opacity={0.45} />
        ))}
        <rect x={(view.x - minX) * s} y={(view.y - minY) * s} width={view.w * s} height={view.h * s} fill="none" stroke="var(--accent)" strokeWidth={1.5} rx={3} />
      </svg>
    </div>
  );
}
