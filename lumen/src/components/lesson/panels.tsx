"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, Send, ImagePlus, Headphones, X, BookOpen } from "lucide-react";
import { useLive, type LiveController, type TranscriptEntry } from "@/lib/client/live";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/misc";
import { Textarea } from "@/components/ui/input";
import { Orb } from "@/components/orb";
import { cn, fileToBase64 } from "@/lib/utils";

// ---------------- Lesson plan rail ----------------
export function PlanRail({ ctl }: { ctl: LiveController }) {
  const plan = useLive((s) => s.plan);
  const current = useLive((s) => s.currentStep);
  const completed = useLive((s) => s.completedSteps);
  const just = useLive((s) => s.justCompleted);
  return (
    <nav aria-label="Lesson plan" className="flex h-full flex-col">
      <div className="px-4 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted">Lesson plan</div>
      <ol className="flex-1 space-y-1 overflow-y-auto px-2 pb-4 scrollbar-thin">
        {plan.length === 0 && <li className="px-3 py-2 text-sm text-muted">Following your lead — no fixed plan.</li>}
        {plan.map((s, i) => {
          const done = completed.includes(i);
          const active = i === current && !done;
          return (
            <li key={i}>
              <button onClick={() => ctl.sendText(`Let's go to step ${i + 1}: ${s.title}`, "jump_step", { context: { stepIndex: i } })} className={cn("group flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition", active ? "bg-surface shadow-hair" : "hover:bg-surface/60", just === i && "step-done-glow")}>
                <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border text-[10px] font-semibold transition", done ? "border-success bg-success text-white" : active ? "border-accent text-accent" : "border-hairline text-muted")}>{done ? <Check className="size-3" strokeWidth={3} /> : i + 1}</span>
                <span className="min-w-0">
                  <span className={cn("block text-[13px] font-medium leading-snug", done && "text-muted line-through decoration-hairline", active && "text-ink")}>{s.title}</span>
                  <span className="mt-0.5 block text-[11px] text-faint">{s.minutes} min</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// ---------------- Transcript ----------------
function Glossed({ text, glossary }: { text: string; glossary: Record<string, string> }) {
  const terms = Object.keys(glossary).sort((a, b) => b.length - a.length);
  if (!terms.length) return <>{text}</>;
  const re = new RegExp(`\\b(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "gi");
  const parts = text.split(re);
  return (
    <>
      {parts.map((p, i) =>
        glossary[p.toLowerCase()] ? (
          <Popover key={i}>
            <PopoverTrigger asChild>
              <button className="underline decoration-accent/50 decoration-dotted decoration-2 underline-offset-[3px] hover:decoration-accent">{p}</button>
            </PopoverTrigger>
            <PopoverContent className="max-w-xs text-sm leading-relaxed">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-accent">
                <BookOpen className="size-3.5" /> {p}
              </div>
              {glossary[p.toLowerCase()]}
            </PopoverContent>
          </Popover>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

function TutorLine({ e, glossary }: { e: TranscriptEntry; glossary: Record<string, string> }) {
  const cur = e.current;
  const ci = e.charIndex ?? 0;
  let curNode: React.ReactNode = null;
  if (cur) {
    const ws = cur.lastIndexOf(" ", Math.max(0, ci - 1)) + 1;
    const we = cur.indexOf(" ", ci) === -1 ? cur.length : cur.indexOf(" ", ci);
    curNode = (
      <>
        {" "}
        <span>{cur.slice(0, ws)}</span>
        <span className="rounded bg-accent-soft px-0.5 text-accent">{cur.slice(ws, we)}</span>
        <span className="text-faint">{cur.slice(we)}</span>
      </>
    );
  }
  if (!e.text && !cur) return null;
  return (
    <div className="flex gap-2.5">
      <Orb size={22} className="mt-0.5" />
      <p className="text-[14px] leading-relaxed text-ink">
        <Glossed text={e.text} glossary={glossary} />
        {curNode}
        {e.interrupted && <span className="ml-1 text-xs text-faint">— interrupted</span>}
      </p>
    </div>
  );
}

export function Transcript({ ctl }: { ctl: LiveController }) {
  const transcript = useLive((s) => s.transcript);
  const glossary = useLive((s) => s.glossary);
  const state = useLive((s) => s.tutorState);
  const [text, setText] = useState("");
  const [image, setImage] = useState<{ mediaType: any; data: string; url: string } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [transcript]);

  const submit = () => {
    if (!text.trim() && !image) return;
    ctl.sendText(text.trim() || "Here's a picture.", "chat", image ? { image: { mediaType: image.mediaType, data: image.data } } : {});
    setText("");
    setImage(null);
  };
  const attach = async (f: File) => {
    if (!f.type.startsWith("image/")) return;
    setImage({ mediaType: f.type === "image/jpg" ? "image/jpeg" : f.type, data: await fileToBase64(f), url: URL.createObjectURL(f) });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted">Conversation</div>
      <div className="flex-1 space-y-4 overflow-y-auto px-4 pb-4 scrollbar-thin" role="log" aria-live="polite" data-testid="transcript">
        {transcript.length === 0 && (
          <div className="space-y-2 pt-2">
            <div className="skeleton h-3 w-4/5" />
            <div className="skeleton h-3 w-3/5" />
          </div>
        )}
        {transcript.map((e) =>
          e.role === "user" ? (
            <div key={e.id} className="flex justify-end">
              <p className="max-w-[85%] rounded-2xl rounded-br-md bg-surface-2 px-3.5 py-2 text-[14px] leading-relaxed text-ink">{e.text}</p>
            </div>
          ) : (
            <TutorLine key={e.id} e={e} glossary={glossary} />
          ),
        )}
        {state === "thinking" && (
          <div className="flex items-center gap-2.5" aria-label="Tutor is thinking">
            <Orb size={22} state="thinking" />
            <div className="skeleton h-3 w-24" />
          </div>
        )}
        <div ref={endRef} />
      </div>
      <div className="border-t border-hairline p-3">
        {image && (
          <div className="relative mb-2 inline-block">
            <img src={image.url} alt="Attachment" className="h-16 rounded-lg border border-hairline object-cover" />
            <button onClick={() => setImage(null)} aria-label="Remove image" className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-ink text-paper">
              <X className="size-3" />
            </button>
          </div>
        )}
        <div className="flex items-end gap-2">
          <Textarea
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            onPaste={(e) => {
              const f = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
              if (f) {
                e.preventDefault();
                attach(f);
              }
            }}
            placeholder="Type a message…"
            className="max-h-32 min-h-10"
            aria-label="Message the tutor"
            data-testid="chat-input"
          />
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && attach(e.target.files[0])} />
          <button onClick={() => fileRef.current?.click()} aria-label="Attach image" className="grid size-10 shrink-0 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink">
            <ImagePlus className="size-[18px]" />
          </button>
          <button onClick={submit} aria-label="Send" data-testid="send" className="accent-gradient grid size-10 shrink-0 place-items-center rounded-xl text-white shadow-md transition active:scale-95">
            <Send className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- Your-turn chip + notices ----------------
export function YourTurnChip({ prompt }: { prompt: string | null }) {
  return (
    <AnimatePresence>
      {prompt && (
        <motion.div data-ui initial={{ opacity: 0, y: -10, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8 }} transition={{ type: "spring", stiffness: 380, damping: 28 }} className="pointer-events-none absolute left-1/2 top-4 z-20 -translate-x-1/2" data-testid="your-turn">
          <div className="glass flex max-w-[min(560px,80vw)] items-center gap-3 rounded-2xl py-2 pl-2 pr-4 shadow-lift">
            <span className="accent-gradient breathe rounded-xl px-2.5 py-1 text-xs font-semibold text-white">Your turn</span>
            <span className="text-sm text-ink">{prompt}</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function EchoNotice() {
  const show = useLive((s) => s.echoWarning);
  if (!show) return null;
  return (
    <div data-ui className="glass absolute right-4 top-4 z-20 flex max-w-xs items-start gap-3 rounded-2xl p-3 text-sm shadow-soft">
      <Headphones className="mt-0.5 size-4 shrink-0 text-accent" />
      <div>
        <div className="font-medium">Hearing an echo</div>
        <div className="text-muted">The mic is picking up the tutor's voice. Headphones make interrupting work much better.</div>
      </div>
      <button onClick={() => useLive.setState({ echoWarning: false })} aria-label="Dismiss" className="text-muted hover:text-ink">
        <X className="size-4" />
      </button>
    </div>
  );
}

export function useElapsed(running = true) {
  const [start] = useState(() => Date.now());
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);
  return Math.floor((now - start) / 1000);
}

export const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function useProgress() {
  const plan = useLive((s) => s.plan);
  const completed = useLive((s) => s.completedSteps);
  return useMemo(() => (plan.length ? completed.length / plan.length : 0), [plan, completed]);
}
