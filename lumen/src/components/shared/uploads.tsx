"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, ImageIcon, Loader2, UploadCloud, X, FileType2 } from "lucide-react";
import { cn } from "@/lib/utils";

export interface UploadInfo {
  id: string;
  filename: string;
  mime: string;
  size?: number;
  pages?: number;
  preview?: string;
}

export async function uploadFiles(files: File[], lessonId?: string): Promise<UploadInfo[]> {
  const fd = new FormData();
  for (const f of files) fd.append("file", f);
  if (lessonId) fd.append("lessonId", lessonId);
  const r = await fetch("/api/uploads", { method: "POST", body: fd });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error ?? "Upload failed");
  return d.uploads;
}

const ACCEPT = "image/*,application/pdf,.pdf,.docx,.txt,.md,text/plain,text/markdown";

/** Upload state for a drop zone / paste target. */
export function useUploads(initial: UploadInfo[] = []) {
  const [items, setItems] = useState<UploadInfo[]>(initial);
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const add = useCallback(async (files: File[]) => {
    const ok = files.filter((f) => f.type.startsWith("image/") || /\.(pdf|docx|txt|md)$/i.test(f.name));
    if (!ok.length) return setError("Lumen can read images, PDFs, Word documents and text files.");
    setError(null);
    setBusy((n) => n + ok.length);
    try {
      const up = await uploadFiles(ok);
      const withPreview = up.map((u, i) => ({ ...u, preview: ok[i]?.type.startsWith("image/") ? URL.createObjectURL(ok[i]) : undefined }));
      setItems((x) => [...x, ...withPreview]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy((n) => n - ok.length);
    }
  }, []);
  const remove = (id: string) => setItems((x) => x.filter((u) => u.id !== id));
  return { items, busy, error, add, remove, setItems };
}

/** Accepts files pasted anywhere on the page (outside text fields that handle their own paste). */
export function usePasteFiles(onFiles: (f: File[]) => void) {
  useEffect(() => {
    const h = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) {
        e.preventDefault();
        onFiles(files);
      }
    };
    window.addEventListener("paste", h);
    return () => window.removeEventListener("paste", h);
  }, [onFiles]);
}

export function DropZone({ onFiles, busy, compact, className }: { onFiles: (f: File[]) => void; busy?: number; compact?: boolean; className?: string }) {
  const [over, setOver] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onFiles([...e.dataTransfer.files]);
      }}
      onClick={() => ref.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && ref.current?.click()}
      aria-label="Upload homework, notes, slides or a photo"
      className={cn("group flex cursor-pointer items-center gap-4 rounded-2xl border-[1.5px] border-dashed border-hairline bg-surface/60 text-left transition hover:border-accent/50 hover:bg-surface", over && "border-accent bg-accent-soft", compact ? "px-4 py-3" : "px-5 py-5", className)}
    >
      <input ref={ref} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => e.target.files && onFiles([...e.target.files])} data-testid="file-input" />
      <span className={cn("grid shrink-0 place-items-center rounded-xl bg-accent-soft text-accent transition group-hover:scale-105", compact ? "size-9" : "size-11")}>{busy ? <Loader2 className="size-5 animate-spin" /> : <UploadCloud className="size-5" />}</span>
      <span>
        <span className="block text-sm font-medium text-ink">{busy ? "Reading your file…" : "Drop a photo of homework, notes, slides or a PDF"}</span>
        <span className="block text-xs text-muted">Images, PDF, DOCX or text — or paste a screenshot (⌘V)</span>
      </span>
    </div>
  );
}

export function UploadChips({ items, onRemove }: { items: UploadInfo[]; onRemove?: (id: string) => void }) {
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((u) => (
        <div key={u.id} className="flex items-center gap-2 rounded-xl border border-hairline bg-surface py-1.5 pl-1.5 pr-2 text-xs shadow-hair">
          {u.preview ? <img src={u.preview} alt="" className="size-7 rounded-lg object-cover" /> : <span className="grid size-7 place-items-center rounded-lg bg-surface-2 text-muted">{u.mime.includes("pdf") ? <FileType2 className="size-4" /> : u.mime.startsWith("image/") ? <ImageIcon className="size-4" /> : <FileText className="size-4" />}</span>}
          <span className="max-w-40 truncate font-medium">{u.filename}</span>
          {onRemove && (
            <button onClick={() => onRemove(u.id)} aria-label={`Remove ${u.filename}`} className="text-muted hover:text-ink">
              <X className="size-3.5" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/** One-shot dictation into a text field (Web Speech API). */
export function useDictation(onText: (t: string, final: boolean) => void) {
  const [on, setOn] = useState(false);
  const rec = useRef<any>(null);
  const supported = typeof window !== "undefined" && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  const toggle = () => {
    if (on) return rec.current?.stop();
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    const r = new SR();
    r.interimResults = true;
    r.lang = navigator.language || "en-US";
    r.onresult = (e: any) => {
      let t = "";
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      onText(t, e.results[e.results.length - 1].isFinal);
    };
    r.onend = () => setOn(false);
    r.onerror = () => setOn(false);
    rec.current = r;
    r.start();
    setOn(true);
  };
  return { on, toggle, supported };
}
