"use client";
import { useEffect, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { latexToHtml } from "./math";
import { useBoard } from "@/lib/client/board-store";
import { estimateSize, type AnyBoardObject } from "@/shared/board";

const KEYS: { label: string; insert: string; cursor?: number }[] = [
  { label: "x²", insert: "^{2}" },
  { label: "xⁿ", insert: "^{}", cursor: -1 },
  { label: "√", insert: "\\sqrt{}", cursor: -1 },
  { label: "a⁄b", insert: "\\frac{}{}", cursor: -3 },
  { label: "×", insert: "\\times " },
  { label: "÷", insert: "\\div " },
  { label: "±", insert: "\\pm " },
  { label: "≠", insert: "\\neq " },
  { label: "≤", insert: "\\le " },
  { label: "≥", insert: "\\ge " },
  { label: "π", insert: "\\pi " },
  { label: "θ", insert: "\\theta " },
  { label: "∞", insert: "\\infty " },
  { label: "∫", insert: "\\int_{}^{} ", cursor: -6 },
  { label: "Σ", insert: "\\sum_{}^{} ", cursor: -6 },
  { label: "lim", insert: "\\lim_{x \\to } ", cursor: -2 },
  { label: "d/dx", insert: "\\frac{d}{dx}" },
  { label: "( )", insert: "\\left(  \\right)", cursor: -8 },
  { label: "sin", insert: "\\sin " },
  { label: "log", insert: "\\log " },
  { label: "→", insert: "\\rightarrow " },
  { label: "Δ", insert: "\\Delta " },
  { label: "α", insert: "\\alpha " },
  { label: "°", insert: "^{\\circ}" },
];

export function MathDialog({ open, onOpenChange, at, editId }: { open: boolean; onOpenChange: (o: boolean) => void; at: [number, number]; editId?: string }) {
  const [latex, setLatex] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    const o = editId ? useBoard.getState().objects[editId] : null;
    setLatex(o?.type === "math" ? (o.data as any).latex : "");
  }, [open, editId]);

  const insert = (k: (typeof KEYS)[number]) => {
    const el = ref.current!;
    const s = el.selectionStart ?? latex.length,
      e = el.selectionEnd ?? latex.length;
    const next = latex.slice(0, s) + k.insert + latex.slice(e);
    setLatex(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = s + k.insert.length + (k.cursor ?? 0);
      el.setSelectionRange(pos, pos);
    });
  };

  const commit = () => {
    if (!latex.trim()) return onOpenChange(false);
    const b = useBoard.getState();
    const size = estimateSize("math", { latex, size: 30 });
    if (editId && b.objects[editId]) b.studentUpdate(editId, { data: { latex }, bbox: { ...b.objects[editId].bbox, ...size } });
    else b.studentAdd({ id: "s" + nanoid(8), page: b.page, author: "student", type: "math", bbox: { x: at[0], y: at[1] - 20, ...size }, data: { latex, size: 30, color: b.color === "auto" ? undefined : b.color }, createdAt: Date.now() } as AnyBoardObject);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={editId ? "Edit math" : "Write math"} description="Type LaTeX or use the keys. It appears on the board as written math.">
        <div className="grid min-h-20 place-items-center rounded-2xl bg-surface-2 px-4 py-4 text-2xl text-ink" aria-live="polite" dangerouslySetInnerHTML={{ __html: latex ? latexToHtml(latex) : '<span class="text-faint text-base">Preview</span>' }} />
        <Input ref={ref} autoFocus value={latex} onChange={(e) => setLatex(e.target.value)} onKeyDown={(e) => e.key === "Enter" && commit()} placeholder="e.g. 2x^2 + 3x - 5 = 0" className="mt-3 font-mono" aria-label="LaTeX" />
        <div className="mt-3 grid grid-cols-8 gap-1.5">
          {KEYS.map((k) => (
            <button key={k.label} onClick={() => insert(k)} className="h-9 rounded-lg border border-hairline bg-surface text-sm text-ink shadow-hair transition hover:bg-surface-2 active:scale-95">
              {k.label}
            </button>
          ))}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" onClick={commit}>
            Put on board
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
