"use client";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { nanoid } from "nanoid";
import { ArrowLeft, Flag, Keyboard, ListChecks, MessageSquare, Moon, Sun, Timer, Maximize2, Minimize2, Settings2, WifiOff, AlertTriangle, Sparkles, X, Layers } from "lucide-react";
import { LiveController, useLive } from "@/lib/client/live";
import { useBoard, visibleWorld } from "@/lib/client/board-store";
import { useSettings, isDark } from "@/lib/client/settings";
import { tts } from "@/lib/client/tts";
import { snapshotRegion } from "@/lib/client/snapshot";
import { Whiteboard, isTyping } from "@/components/board/whiteboard";
import { BoardToolbar, PageTabs, Minimap } from "@/components/board/toolbar";
import { MathDialog } from "@/components/board/math-dialog";
import { BoardActionsContext } from "@/components/board/objects";
import { Mixed } from "@/components/board/math";
import { Dock, CaptionBar } from "@/components/lesson/dock";
import { PlanRail, Transcript, YourTurnChip, EchoNotice, useElapsed, fmtTime, useProgress } from "@/components/lesson/panels";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { Badge, Kbd, Tip } from "@/components/ui/misc";
import { SUBJECTS } from "@/shared/subjects";
import { bboxUnion, describeObject, type AnyBoardObject } from "@/shared/board";
import { cn, fileToBase64 } from "@/lib/utils";

const SHORTCUTS: [string, string][] = [
  ["Hold Space", "Push-to-talk (in push mode) · Space + drag pans in always-listening mode"],
  ["Esc", "Stop the tutor / clear selection"],
  ["⌘/Ctrl + Enter", "Check my work"],
  ["V / S", "Select / lasso"],
  ["P / H / E", "Pen / highlighter / eraser"],
  ["A / R / O", "Arrow / rectangle / ellipse"],
  ["T / M / N", "Text / math / sticky note"],
  ["L", "Laser pointer — point while you talk"],
  ["⌘/Ctrl + Z", "Undo (your work only)"],
  ["⌘/Ctrl + Shift + Z", "Redo"],
  ["⌘/Ctrl + C / V", "Copy / paste (images paste onto the board)"],
  ["Delete", "Delete selection"],
  ["F", "Focus mode"],
  ["0", "Zoom to fit"],
  ["?", "This sheet"],
];

interface LessonMeta {
  id: string;
  title: string;
  subject: string;
  topic: string;
}

export default function LessonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const ctl = useMemo(() => (typeof window === "undefined" ? null : new LiveController(id)), [id]);
  const [meta, setMeta] = useState<LessonMeta | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [math, setMath] = useState<{ open: boolean; at: [number, number]; editId?: string }>({ open: false, at: [0, 0] });
  const [shortcuts, setShortcuts] = useState(false);
  const [ending, setEnding] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [sheet, setSheet] = useState<null | "plan" | "chat">(null);
  const [card, setCard] = useState<null | { front: string; back: string; loading: boolean }>(null);
  const [toast, setToast] = useState<string | null>(null);
  const tutorState = useLive((s) => s.tutorState);
  const connected = useLive((s) => s.connected);
  const ready = useLive((s) => s.ready);
  const error = useLive((s) => s.error);
  const focusMode = useBoard((s) => s.focusMode);
  const yourTurn = useBoard((s) => s.yourTurn);
  const selection = useBoard((s) => s.selection);
  const settings = useSettings((s) => s.settings);
  const update = useSettings((s) => s.update);
  const elapsed = useElapsed();
  const progress = useProgress();
  const dark = isDark(settings.theme);

  // ---- lifecycle ----
  useEffect(() => {
    fetch(`/api/lessons/${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        setMeta(d.lesson);
        const o = d.lesson.options ?? {};
        tts.muted = o.voice === false;
        if (o.pace === "slow" || o.pace === "fast") useLive.setState({ pace: o.pace });
      })
      .catch(() => setNotFound(true));
  }, [id]);
  useEffect(() => {
    if (!ctl) return;
    useBoard.getState().reset([], 0, 1);
    useLive.setState({ transcript: [], plan: [], completedSteps: [], currentStep: 0, ready: false, error: null, tutorState: "idle", caption: null, glossary: {} });
    ctl.connect();
    if (settings.voiceEnabled && settings.ttsEngine === "kokoro") tts.loadKokoro();
    if (settings.listenMode === "always" && settings.voiceEnabled) {
      // The browser needs a gesture before the mic/audio start: arm on first interaction.
      const arm = () => {
        tts.unlock();
        if (!useLive.getState().listening) ctl.startListening().catch(() => {});
      };
      window.addEventListener("pointerdown", arm, { once: true });
      return () => {
        window.removeEventListener("pointerdown", arm);
        ctl.dispose();
      };
    }
    return () => {
      tts.muted = false;
      ctl.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctl]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // ---- pomodoro ----
  const pomoLeft = settings.pomodoro ? 25 * 60 - (elapsed % (30 * 60)) : null;
  const onBreak = pomoLeft !== null && pomoLeft <= 0;
  const prevBreak = useRef(false);
  useEffect(() => {
    if (onBreak && !prevBreak.current) setToast("Pomodoro done — take a 5 minute break. Stretch, drink some water.");
    prevBreak.current = onBreak;
  }, [onBreak]);

  // ---- board helpers ----
  const viewCenter = useCallback((): [number, number] => {
    const b = useBoard.getState();
    const v = visibleWorld(b.camera, b.viewport);
    return [v.x + v.w / 2 - 80, v.y + v.h / 2 - 30];
  }, []);

  const addImage = useCallback(
    async (f: File) => {
      const data = await fileToBase64(f);
      const src = `data:${f.type};base64,${data}`;
      const img = new Image();
      img.src = src;
      await img.decode().catch(() => {});
      const maxW = 520;
      const s = Math.min(1, maxW / (img.naturalWidth || maxW));
      const w = (img.naturalWidth || 400) * s,
        h = (img.naturalHeight || 300) * s;
      const [cx, cy] = viewCenter();
      const b = useBoard.getState();
      b.studentAdd({ id: "s" + nanoid(8), page: b.page, author: "student", type: "image", bbox: { x: cx - w / 2 + 80, y: cy - h / 2 + 30, w, h }, data: { src, alt: f.name || "pasted image" }, createdAt: Date.now() } as AnyBoardObject);
      setToast("Image added — ask about it, or press Check my work.");
    },
    [viewCenter],
  );

  const makeCard = useCallback(async () => {
    const b = useBoard.getState();
    const objs = b.selection.map((i) => b.objects[i]).filter(Boolean);
    if (!objs.length) return setToast("Select something on the board first (V or S).");
    setCard({ front: "", back: "", loading: true });
    const region = objs.map((o) => o.bbox).reduce(bboxUnion);
    const image = await snapshotRegion(region, 800).catch(() => undefined);
    const r = await fetch("/api/flashcards/suggest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ description: objs.map(describeObject).join("\n"), image, topic: meta?.topic }) });
    const d = await r.json().catch(() => ({}));
    setCard({ front: d.front ?? "", back: d.back ?? "", loading: false });
  }, [meta]);

  const saveCard = async () => {
    if (!card?.front || !card.back) return;
    await fetch("/api/flashcards", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lessonId: id, subject: meta?.subject, front: card.front, back: card.back }) });
    setCard(null);
    setToast("Flashcard saved to Review.");
  };

  const endLesson = async () => {
    setEnding(true);
    ctl?.interrupt("button");
    await ctl?.sendThumbnail();
    const r = await fetch(`/api/lessons/${id}/summary`, { method: "POST" });
    if (!r.ok) {
      setEnding(false);
      setEndOpen(false);
      const d = await r.json().catch(() => ({}));
      useLive.setState({ error: d.error ?? "Couldn't write the study guide. Try again." });
      return;
    }
    router.push(`/library/${id}`);
  };

  // ---- keyboard ----
  useEffect(() => {
    if (!ctl) return;
    const down = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      const mod = e.metaKey || e.ctrlKey;
      const b = useBoard.getState();
      const k = e.key.toLowerCase();
      if (e.code === "Space") {
        if (settings.listenMode === "push" && !e.altKey) {
          e.preventDefault();
          if (!e.repeat) ctl.pttDown();
        }
        return;
      }
      if (e.key === "Escape") {
        if (!ctl.interrupt("escape")) b.select([]);
        return;
      }
      if (mod && e.key === "Enter") return void (e.preventDefault(), ctl.checkWork());
      if (mod && k === "z") return void (e.preventDefault(), e.shiftKey ? b.redo() : b.undo());
      if (mod && k === "y") return void (e.preventDefault(), b.redo());
      if (mod && k === "c") return b.selection.length ? b.copy() : undefined;
      if (mod && k === "a") return void (e.preventDefault(), b.select(Object.values(b.objects).filter((o) => o.page === b.page && o.author === "student").map((o) => o.id)));
      if (mod || e.altKey) return;
      if ((e.key === "Delete" || e.key === "Backspace") && b.selection.length) {
        const mine = b.selection.filter((i) => b.objects[i]?.author === "student");
        if (mine.length) b.studentRemove(mine);
        return;
      }
      const toolKeys: Record<string, any> = { v: "select", s: "lasso", p: "pen", h: "highlighter", e: "eraser", a: "arrow", r: "rect", o: "ellipse", t: "text", n: "sticky", l: "laser" };
      if (toolKeys[k]) return b.setTool(toolKeys[k]);
      if (k === "m") {
        e.preventDefault();
        const area = b.yourTurn?.area;
        return setMath({ open: true, at: area ? [area.x + 24, area.y + 50] : viewCenter() });
      }
      if (k === "f") return useBoard.setState({ focusMode: !b.focusMode });
      if (k === "0") return b.zoomToFit();
      if (e.key === "?") return setShortcuts(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" && settings.listenMode === "push") ctl.pttUp();
    };
    const paste = (e: ClipboardEvent) => {
      if (isTyping(e as any)) return;
      const f = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (f) {
        e.preventDefault();
        addImage(f);
      } else useBoard.getState().paste();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("paste", paste);
    };
  }, [ctl, settings.listenMode, addImage, viewCenter]);

  const actions = useMemo(
    () => ({
      whyStep: (objectId: string, stepIndex: number) => ctl?.sendText(`Why did we do step ${stepIndex + 1}?`, "why_step", { context: { targetId: objectId, stepIndex } }),
      explainStep: (objectId: string, stepIndex: number) => ctl?.sendText(`Can you explain step ${stepIndex + 1} a different way?`, "explain_differently", { context: { targetId: objectId, stepIndex } }),
      editObject: (oid: string) => {
        const o = useBoard.getState().objects[oid];
        if (o?.type === "math" && o.author === "student") setMath({ open: true, at: [o.bbox.x, o.bbox.y], editId: oid });
      },
    }),
    [ctl],
  );

  if (notFound)
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div>
          <h1 className="text-xl font-semibold">Lesson not found</h1>
          <p className="mt-1 text-muted">It may have been deleted.</p>
          <Link href="/" className={buttonVariants({ variant: "primary", className: "mt-4" })}>
            Back home
          </Link>
        </div>
      </div>
    );
  if (!ctl) return null;

  const subj = SUBJECTS.find((s) => s.key === meta?.subject);
  const hideRails = focusMode;

  return (
    <BoardActionsContext.Provider value={actions}>
      <div className={cn("flex h-dvh flex-col overflow-hidden bg-paper", dark && "board-chalk")}>
        {/* ---------- top bar ---------- */}
        <header className={cn("relative z-30 flex h-14 shrink-0 items-center gap-2 border-b border-hairline/70 bg-paper/85 px-2 backdrop-blur-xl transition-all sm:px-3", focusMode && "-mt-14 opacity-0")}>
          <Tip label="Home">
            <Link href="/" aria-label="Back to home" className="grid size-9 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink">
              <ArrowLeft className="size-[18px]" />
            </Link>
          </Tip>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[15px] font-semibold tracking-tight" data-testid="lesson-title">
                {meta ? <Mixed text={meta.title} /> : <span className="skeleton inline-block h-4 w-48 align-middle" />}
              </h1>
              {subj && (
                <Badge className="hidden sm:inline-flex" style={{ background: subj.color, color: subj.ink }}>
                  {subj.label}
                </Badge>
              )}
            </div>
            <div className="mt-1 hidden h-1 w-40 overflow-hidden rounded-full bg-surface-2 sm:block" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Lesson progress">
              <motion.div className="accent-gradient h-full rounded-full" animate={{ width: `${Math.max(3, progress * 100)}%` }} />
            </div>
          </div>
          <div className="flex items-center gap-0.5">
            <Tip label={settings.pomodoro ? "Pomodoro (25/5)" : "Time in lesson"}>
              <button onClick={() => update({ pomodoro: !settings.pomodoro })} className={cn("flex h-9 items-center gap-1.5 rounded-xl px-2.5 font-mono text-[13px] tabular-nums hover:bg-surface-2", onBreak ? "text-success" : "text-muted")} aria-label="Timer — click to toggle Pomodoro">
                <Timer className="size-4" />
                {pomoLeft !== null ? (onBreak ? "Break" : fmtTime(pomoLeft)) : fmtTime(elapsed)}
              </button>
            </Tip>
            <Tip label="Lesson plan">
              <button onClick={() => setSheet("plan")} className="grid size-9 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink lg:hidden" aria-label="Show lesson plan">
                <ListChecks className="size-[18px]" />
              </button>
            </Tip>
            <Tip label="Conversation">
              <button onClick={() => setSheet("chat")} className="grid size-9 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink xl:hidden" aria-label="Show conversation">
                <MessageSquare className="size-[18px]" />
              </button>
            </Tip>
            <Tip label="Make a flashcard from selection">
              <button onClick={makeCard} disabled={!selection.length} className="hidden size-9 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-30 sm:grid" aria-label="Make a flashcard from selection">
                <Layers className="size-[18px]" />
              </button>
            </Tip>
            <Tip label={focusMode ? "Exit focus mode" : "Focus mode"} shortcut="F">
              <button onClick={() => useBoard.setState({ focusMode: !focusMode })} className="hidden size-9 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink sm:grid" aria-label="Focus mode">
                {focusMode ? <Minimize2 className="size-[18px]" /> : <Maximize2 className="size-[18px]" />}
              </button>
            </Tip>
            <Tip label="Keyboard shortcuts" shortcut="?">
              <button onClick={() => setShortcuts(true)} className="hidden size-9 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink md:grid" aria-label="Keyboard shortcuts">
                <Keyboard className="size-[18px]" />
              </button>
            </Tip>
            <Tip label={dark ? "Light mode" : "Dark mode"}>
              <button onClick={() => update({ theme: dark ? "light" : "dark" })} className="grid size-9 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink" aria-label="Toggle theme">
                {dark ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
              </button>
            </Tip>
            <Tip label="Settings">
              <Link href="/settings" className="hidden size-9 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink sm:grid" aria-label="Settings">
                <Settings2 className="size-[18px]" />
              </Link>
            </Tip>
            <Button size="sm" variant="secondary" className="ml-1" onClick={() => setEndOpen(true)} data-testid="end-lesson">
              <Flag className="size-3.5" />
              <span className="hidden sm:inline">End & summarize</span>
              <span className="sm:hidden">End</span>
            </Button>
          </div>
        </header>

        <div className="relative flex min-h-0 flex-1">
          {/* ---------- plan rail ---------- */}
          <aside className={cn("hidden w-60 shrink-0 border-r border-hairline/70 bg-paper/60 transition-all lg:block", hideRails && "lg:-ml-60 lg:opacity-0")}>
            <PlanRail ctl={ctl} />
          </aside>

          {/* ---------- board ---------- */}
          <main className="relative min-w-0 flex-1" aria-label="Whiteboard">
            <Whiteboard tutorState={tutorState} onStudentIdle={() => ctl.onStudentIdle()} onRequestMath={(at, editId) => setMath({ open: true, at, editId })} />
            <BoardToolbar hidden={focusMode} title={meta?.title ?? "lumen-board"} />
            <div data-ui className="absolute right-3 top-3 z-20 flex flex-col items-end gap-2">
              <PageTabs />
            </div>
            <div data-ui className="absolute bottom-24 right-3 z-20 hidden md:block">
              <Minimap />
            </div>
            <YourTurnChip prompt={yourTurn?.prompt ?? null} />
            <EchoNotice />
            <CaptionBar />
            <Dock ctl={ctl} />
            {!ready && connected === false && (
              <div data-ui className="glass absolute left-1/2 top-16 z-30 flex -translate-x-1/2 items-center gap-2 rounded-xl px-3 py-1.5 text-sm text-muted shadow-soft">
                <WifiOff className="size-4" /> Connecting…
              </div>
            )}
            <AnimatePresence>
              {error && (
                <motion.div data-ui role="alert" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="absolute left-1/2 top-16 z-30 flex max-w-lg -translate-x-1/2 items-start gap-2.5 rounded-2xl border border-danger/30 bg-surface px-4 py-3 text-sm shadow-lift">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" />
                  <span className="flex-1">{error}</span>
                  <button onClick={() => useLive.setState({ error: null })} aria-label="Dismiss" className="text-muted hover:text-ink">
                    <X className="size-4" />
                  </button>
                </motion.div>
              )}
              {toast && (
                <motion.div data-ui role="status" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="glass absolute left-1/2 top-16 z-30 -translate-x-1/2 rounded-xl px-4 py-2 text-sm shadow-soft">
                  {toast}
                </motion.div>
              )}
            </AnimatePresence>
          </main>

          {/* ---------- transcript ---------- */}
          <aside className={cn("hidden w-[340px] shrink-0 border-l border-hairline/70 bg-paper/60 transition-all xl:block", hideRails && "xl:-mr-[340px] xl:opacity-0")}>
            <Transcript ctl={ctl} />
          </aside>
        </div>

        {/* ---------- mobile / tablet sheets ---------- */}
        <AnimatePresence>
          {sheet && (
            <>
              <motion.div className="fixed inset-0 z-40 bg-black/25" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSheet(null)} />
              <motion.aside
                role="dialog"
                aria-label={sheet === "plan" ? "Lesson plan" : "Conversation"}
                initial={{ x: sheet === "plan" ? "-100%" : "100%" }}
                animate={{ x: 0 }}
                exit={{ x: sheet === "plan" ? "-100%" : "100%" }}
                transition={{ type: "spring", stiffness: 380, damping: 36 }}
                className={cn("fixed bottom-0 top-0 z-50 w-[min(380px,90vw)] bg-paper shadow-lift", sheet === "plan" ? "left-0" : "right-0")}
              >
                <button onClick={() => setSheet(null)} aria-label="Close" className="absolute right-3 top-3 z-10 grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-2">
                  <X className="size-4" />
                </button>
                {sheet === "plan" ? <PlanRail ctl={ctl} /> : <Transcript ctl={ctl} />}
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        <MathDialog open={math.open} at={math.at} editId={math.editId} onOpenChange={(o) => setMath((m) => ({ ...m, open: o }))} />

        <Dialog open={shortcuts} onOpenChange={setShortcuts}>
          <DialogContent title="Keyboard shortcuts" description="Everything works with a pen or touch too.">
            <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2.5 text-sm">
              {SHORTCUTS.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt>
                    <Kbd>{k}</Kbd>
                  </dt>
                  <dd className="text-muted">{v}</dd>
                </div>
              ))}
            </dl>
          </DialogContent>
        </Dialog>

        <Dialog open={endOpen} onOpenChange={(o) => !ending && setEndOpen(o)}>
          <DialogContent title="End this lesson?" description="Lumen will write a study guide, make flashcards, and save the board so you can replay it.">
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setEndOpen(false)} disabled={ending}>
                Keep going
              </Button>
              <Button variant="primary" onClick={endLesson} disabled={ending} data-testid="confirm-end">
                {ending ? (
                  <>
                    <Sparkles className="size-4 animate-pulse" /> Writing your study guide…
                  </>
                ) : (
                  "End & summarize"
                )}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog open={!!card} onOpenChange={(o) => !o && setCard(null)}>
          <DialogContent title="New flashcard" description="Made from your selection. Edit anything before saving.">
            {card?.loading ? (
              <div className="space-y-3 py-2">
                <div className="skeleton h-16" />
                <div className="skeleton h-16" />
              </div>
            ) : (
              card && (
                <div className="space-y-3">
                  <label className="block text-xs font-medium text-muted">
                    Front
                    <Textarea className="mt-1" value={card.front} onChange={(e) => setCard({ ...card, front: e.target.value })} />
                  </label>
                  <label className="block text-xs font-medium text-muted">
                    Back
                    <Textarea className="mt-1" value={card.back} onChange={(e) => setCard({ ...card, back: e.target.value })} />
                  </label>
                  <div className="flex justify-end gap-2 pt-1">
                    <Button variant="ghost" onClick={() => setCard(null)}>
                      Cancel
                    </Button>
                    <Button variant="primary" onClick={saveCard} disabled={!card.front || !card.back}>
                      Save card
                    </Button>
                  </div>
                </div>
              )
            )}
          </DialogContent>
        </Dialog>
      </div>
    </BoardActionsContext.Provider>
  );
}
