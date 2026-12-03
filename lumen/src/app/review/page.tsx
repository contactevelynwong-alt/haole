"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Layers, ListChecks, Sparkles, Loader2, Check, X, ArrowRight, PartyPopper, Pen, Eraser, Undo2, Trash2, RotateCcw } from "lucide-react";
import { TopNav } from "@/components/nav";
import { Mixed } from "@/components/board/math";
import { Whiteboard } from "@/components/board/whiteboard";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Kbd } from "@/components/ui/misc";
import { useBoard } from "@/lib/client/board-store";
import { snapshotRegion } from "@/lib/client/snapshot";
import { previewIntervals, type FsrsCard, type Grade } from "@/shared/fsrs";
import { bboxUnion } from "@/shared/board";
import { subjectOf } from "@/shared/subjects";
import { cn } from "@/lib/utils";

type Card = FsrsCard & { id: string; front: string; back: string; subject: string; lessonId: string | null };

function ReviewPage() {
  const params = useSearchParams();
  const lessonParam = params.get("lesson");
  const [mode, setMode] = useState<"cards" | "quiz">(lessonParam ? "quiz" : "cards");
  return (
    <div className="min-h-dvh pb-24">
      <TopNav />
      <main className="mx-auto max-w-3xl px-5 pt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Review</h1>
            <p className="mt-1 text-sm text-muted">Short, spaced practice is how it sticks.</p>
          </div>
          <div className="flex rounded-xl bg-surface-2 p-1" role="tablist">
            {(
              [
                ["cards", "Flashcards", Layers],
                ["quiz", "Quiz", ListChecks],
              ] as const
            ).map(([k, l, I]) => (
              <button key={k} role="tab" aria-selected={mode === k} onClick={() => setMode(k)} className={cn("flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition", mode === k ? "bg-surface text-ink shadow-hair" : "text-muted hover:text-ink")} data-testid={`mode-${k}`}>
                <I className="size-4" />
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-8">{mode === "cards" ? <Flashcards /> : <Quiz lessonId={lessonParam} />}</div>
      </main>
    </div>
  );
}

// ---------------- flashcards ----------------
const GRADES: { g: Grade; label: string; cls: string }[] = [
  { g: 1, label: "Again", cls: "text-danger" },
  { g: 2, label: "Hard", cls: "text-[#C98A16]" },
  { g: 3, label: "Good", cls: "text-success" },
  { g: 4, label: "Easy", cls: "text-accent" },
];

function Flashcards() {
  const [queue, setQueue] = useState<Card[] | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [done, setDone] = useState(0);
  const [ahead, setAhead] = useState(false);
  const load = useCallback((all = false) => {
    setAhead(all);
    fetch(all ? "/api/flashcards" : "/api/flashcards?due")
      .then((r) => r.json())
      .then((c) => setQueue(all ? c.slice(0, 20) : c));
  }, []);
  useEffect(() => load(), [load]);

  const card = queue?.[0];
  const grade = useCallback(
    async (g: Grade) => {
      if (!card || !flipped) return;
      setFlipped(false);
      setDone((d) => d + 1);
      // "Again" puts the card back at the end of this session.
      setQueue((q) => (q ? (g === 1 ? [...q.slice(1), card] : q.slice(1)) : q));
      fetch(`/api/flashcards/${card.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ grade: g }) });
    },
    [card, flipped],
  );

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea")) return;
      if (e.code === "Space" || e.key === "Enter") {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (["1", "2", "3", "4"].includes(e.key)) grade(Number(e.key) as Grade);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [grade]);

  if (!queue) return <div className="skeleton mx-auto h-72 rounded-3xl" />;
  if (!card)
    return (
      <div className="flex flex-col items-center py-12 text-center" data-testid="cards-done">
        <span className="grid size-14 place-items-center rounded-2xl bg-success/15 text-success">
          <PartyPopper className="size-6" />
        </span>
        <h2 className="mt-4 text-lg font-semibold">{done ? `Nice — ${done} reviews done` : "Nothing due right now"}</h2>
        <p className="mt-1 max-w-sm text-sm text-muted">{done ? "Lumen will bring each card back right before you'd forget it." : "Finish a lesson to get flashcards, or practice ahead."}</p>
        <div className="mt-5 flex gap-2">
          {!ahead && (
            <Button variant="secondary" onClick={() => load(true)}>
              <RotateCcw className="size-4" /> Practice ahead
            </Button>
          )}
          <Link href="/">
            <Button variant="primary">Start a lesson</Button>
          </Link>
        </div>
      </div>
    );

  const s = subjectOf(card.subject);
  const iv = previewIntervals(card);
  return (
    <div>
      <div className="mb-3 flex items-center justify-between text-sm text-muted">
        <span>
          {queue.length} left{ahead ? " (practicing ahead)" : ""}
        </span>
        <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: s.color, color: s.ink }}>
          {s.label}
        </span>
      </div>
      <div className="[perspective:1600px]">
        <motion.button
          key={card.id + done}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0, rotateY: flipped ? 180 : 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 26 }}
          onClick={() => setFlipped((f) => !f)}
          className="relative block h-72 w-full rounded-3xl text-left [transform-style:preserve-3d]"
          aria-label={flipped ? "Show question" : "Show answer"}
          data-testid="flashcard-face"
        >
          <div className="absolute inset-0 grid place-items-center rounded-3xl border border-hairline bg-surface p-8 text-center text-xl font-medium shadow-soft [backface-visibility:hidden]">
            <Mixed text={card.front} />
            <span className="absolute bottom-4 text-xs font-normal text-faint">
              Press <Kbd>Space</Kbd> to flip
            </span>
          </div>
          <div className="absolute inset-0 grid place-items-center rounded-3xl border border-accent/30 bg-surface p-8 text-center text-lg shadow-soft [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <div>
              <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-accent">Answer</div>
              <Mixed text={card.back} />
            </div>
          </div>
        </motion.button>
      </div>
      <div className={cn("mt-5 grid grid-cols-4 gap-2 transition", !flipped && "pointer-events-none opacity-30")} aria-hidden={!flipped}>
        {GRADES.map(({ g, label, cls }) => (
          <button key={g} onClick={() => grade(g)} className="rounded-2xl border border-hairline bg-surface px-2 py-3 text-center shadow-hair transition hover:-translate-y-0.5 hover:shadow-soft" data-testid={`grade-${g}`}>
            <div className={cn("text-sm font-semibold", cls)}>{label}</div>
            <div className="mt-0.5 text-xs text-muted">
              <Kbd>{g}</Kbd> · {iv[g]}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------- quiz ----------------
interface Q {
  kind: "mcq" | "short" | "board";
  prompt: string;
  choices?: string[];
  answer: number | string;
  explanation: string;
}
interface Fb {
  correct: boolean;
  score: number;
  feedback: string;
}

function Quiz({ lessonId }: { lessonId: string | null }) {
  const [lessons, setLessons] = useState<{ id: string; title: string; subject: string }[]>([]);
  const [topic, setTopic] = useState("");
  const [quiz, setQuiz] = useState<{ id: string; questions: Q[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState("");
  const [fb, setFb] = useState<(Fb | null)[]>([]);
  const [grading, setGrading] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    fetch("/api/lessons")
      .then((r) => r.json())
      .then((rows) => setLessons(rows.slice(0, 8)));
  }, []);

  const start = useCallback(async (body: { lessonId?: string; topic?: string }) => {
    setLoading(true);
    setError(null);
    const r = await fetch("/api/quiz", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, count: 5 }) });
    const d = await r.json();
    setLoading(false);
    if (!r.ok) return setError(d.error ?? "Couldn't make a quiz");
    setQuiz(d);
    setI(0);
    setFb([]);
    setAnswer("");
  }, []);
  useEffect(() => {
    if (lessonId && !started.current) {
      started.current = true;
      start({ lessonId });
    }
  }, [lessonId, start]);

  const q = quiz?.questions[i];
  const submit = async (value: string, image?: any) => {
    if (!quiz || !q) return;
    setGrading(true);
    const r = await fetch(`/api/quiz/${quiz.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ index: i, answer: value, image }) });
    const d = await r.json();
    setGrading(false);
    const copy = [...fb];
    copy[i] = r.ok ? d : { correct: false, score: 0, feedback: d.error ?? "Couldn't grade that one." };
    setFb(copy);
  };
  const next = () => {
    setAnswer("");
    setI((x) => x + 1);
  };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!q || (e.target as HTMLElement).closest("input,textarea")) return;
      if (q.kind === "mcq" && !fb[i] && ["1", "2", "3", "4"].includes(e.key)) submit(String(Number(e.key) - 1));
      else if (fb[i] && e.key === "Enter") next();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  if (loading)
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-sm text-muted">
        <Loader2 className="size-6 animate-spin text-accent" /> Writing your quiz…
      </div>
    );
  if (!quiz)
    return (
      <div className="space-y-6">
        {error && <p className="rounded-2xl border border-danger/30 p-3 text-sm text-danger">{error}</p>}
        <div className="rounded-2xl border border-hairline bg-surface p-5 shadow-hair">
          <h2 className="font-semibold">Quiz me on…</h2>
          <div className="mt-3 flex gap-2">
            <Input value={topic} onChange={(e) => setTopic(e.target.value)} onKeyDown={(e) => e.key === "Enter" && topic.trim() && start({ topic })} placeholder="Any topic, e.g. the chain rule" aria-label="Quiz topic" />
            <Button variant="primary" disabled={!topic.trim()} onClick={() => start({ topic })}>
              <Sparkles className="size-4" /> Go
            </Button>
          </div>
        </div>
        {lessons.length > 0 && (
          <div>
            <h3 className="mb-3 text-sm font-semibold text-muted">Or a recent lesson</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {lessons.map((l) => {
                const s = subjectOf(l.subject);
                return (
                  <button key={l.id} onClick={() => start({ lessonId: l.id })} className="flex items-center gap-3 rounded-2xl border border-hairline bg-surface p-3 text-left shadow-hair transition hover:-translate-y-0.5 hover:shadow-soft">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl font-semibold" style={{ background: s.color, color: s.ink }}>
                      {s.emoji}
                    </span>
                    <span className="line-clamp-1 text-sm font-medium">
                      <Mixed text={l.title} />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );

  if (!q) {
    const score = fb.reduce((a, f) => a + (f?.score ?? 0), 0) / quiz.questions.length;
    return (
      <div className="flex flex-col items-center py-10 text-center" data-testid="quiz-done">
        <div className="relative grid size-28 place-items-center">
          <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
            <circle cx="50" cy="50" r="44" fill="none" stroke="var(--surface-2)" strokeWidth="8" />
            <motion.circle cx="50" cy="50" r="44" fill="none" stroke="var(--accent)" strokeWidth="8" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: score }} transition={{ duration: 1 }} />
          </svg>
          <span className="text-2xl font-semibold tabular-nums">{Math.round(score * 100)}%</span>
        </div>
        <h2 className="mt-4 text-lg font-semibold">{score >= 0.8 ? "Excellent work" : score >= 0.5 ? "Solid — a few to revisit" : "Good practice — let's shore this up"}</h2>
        <p className="mt-1 text-sm text-muted">Mistakes go into your mistake log so future lessons and quizzes target them.</p>
        <div className="mt-5 flex gap-2">
          <Button variant="secondary" onClick={() => setQuiz(null)}>
            Another quiz
          </Button>
          {lessonId && (
            <Link href={`/library/${lessonId}`}>
              <Button variant="primary">Back to lesson</Button>
            </Link>
          )}
        </div>
      </div>
    );
  }

  const f = fb[i];
  return (
    <div data-testid="quiz">
      <div className="mb-4 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
          <motion.div className="accent-gradient h-full" animate={{ width: `${(i / quiz.questions.length) * 100}%` }} />
        </div>
        <span className="text-xs tabular-nums text-muted">
          {i + 1} / {quiz.questions.length}
        </span>
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={i} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} className="rounded-3xl border border-hairline bg-surface p-6 shadow-soft">
          <div className="text-xs font-semibold uppercase tracking-wider text-accent">{q.kind === "mcq" ? "Multiple choice" : q.kind === "short" ? "Short answer" : "Solve on the board"}</div>
          <div className="mt-2 text-lg font-medium leading-relaxed" data-testid="quiz-prompt">
            <Mixed text={q.prompt} />
          </div>
          <div className="mt-5">
            {q.kind === "mcq" && (
              <div className="grid gap-2">
                {q.choices?.map((c, ci) => {
                  const picked = f && answer === String(ci);
                  const right = f && ci === q.answer;
                  return (
                    <button
                      key={ci}
                      disabled={!!f || grading}
                      onClick={() => {
                        setAnswer(String(ci));
                        submit(String(ci));
                      }}
                      className={cn("flex items-center gap-3 rounded-2xl border px-4 py-3 text-left text-[15px] transition", right ? "border-success bg-success/10" : picked ? "border-danger bg-danger/5" : "border-hairline hover:border-accent/40 hover:bg-surface-2")}
                      data-testid={`choice-${ci}`}
                    >
                      <Kbd>{ci + 1}</Kbd>
                      <span className="flex-1">
                        <Mixed text={c} />
                      </span>
                      {right && <Check className="size-4 text-success" />}
                      {picked && !right && <X className="size-4 text-danger" />}
                    </button>
                  );
                })}
              </div>
            )}
            {q.kind === "short" && (
              <div className="flex gap-2">
                <Textarea rows={2} value={answer} disabled={!!f} onChange={(e) => setAnswer(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), answer.trim() && submit(answer))} placeholder="Your answer" aria-label="Your answer" />
                {!f && (
                  <Button variant="primary" onClick={() => submit(answer)} disabled={!answer.trim() || grading}>
                    {grading ? <Loader2 className="size-4 animate-spin" /> : "Check"}
                  </Button>
                )}
              </div>
            )}
            {q.kind === "board" && <BoardAnswer key={i} disabled={!!f || grading} grading={grading} onSubmit={(img) => submit("(see board)", img)} />}
          </div>
          {grading && q.kind !== "short" && (
            <div className="mt-4 flex items-center gap-2 text-sm text-muted">
              <Loader2 className="size-4 animate-spin" /> Checking…
            </div>
          )}
          {f && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cn("mt-5 rounded-2xl p-4 text-sm leading-relaxed", f.correct ? "bg-success/10" : "bg-surface-2")} data-testid="quiz-feedback">
              <div className={cn("mb-1 font-semibold", f.correct ? "text-success" : "text-ink")}>{f.correct ? "Correct" : f.score > 0 ? "Partly right" : "Not quite"}</div>
              <Mixed text={f.feedback} />
              <div className="mt-3 flex justify-end">
                <Button variant="primary" size="sm" onClick={next} data-testid="quiz-next">
                  {i + 1 < quiz.questions.length ? "Next" : "See results"} <ArrowRight className="size-3.5" />
                </Button>
              </div>
            </motion.div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function BoardAnswer({ disabled, grading, onSubmit }: { disabled: boolean; grading: boolean; onSubmit: (img: any) => void }) {
  const tool = useBoard((s) => s.tool);
  const has = useBoard((s) => Object.values(s.objects).some((o) => o.author === "student"));
  useEffect(() => {
    useBoard.getState().reset([], 0, 1);
    useBoard.setState({ tool: "pen", camera: { x: 0, y: 0, zoom: 1 } });
  }, []);
  const send = async () => {
    const objs = Object.values(useBoard.getState().objects).filter((o) => o.author === "student");
    if (!objs.length) return;
    const img = await snapshotRegion(objs.map((o) => o.bbox).reduce(bboxUnion), 1000);
    onSubmit(img);
  };
  return (
    <div>
      <div className="relative h-80 overflow-hidden rounded-2xl border border-hairline">
        <Whiteboard readOnly={disabled} />
        <div data-ui className="glass absolute left-2 top-2 flex gap-0.5 rounded-xl p-1 shadow-soft">
          {(
            [
              ["pen", Pen, "Pen"],
              ["eraser", Eraser, "Eraser"],
            ] as const
          ).map(([t, I, l]) => (
            <button key={t} onClick={() => useBoard.getState().setTool(t)} aria-label={l} className={cn("grid size-8 place-items-center rounded-lg", tool === t ? "bg-accent-soft text-accent" : "text-muted hover:bg-surface-2")}>
              <I className="size-4" />
            </button>
          ))}
          <button onClick={() => useBoard.getState().undo()} aria-label="Undo" className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-2">
            <Undo2 className="size-4" />
          </button>
          <button onClick={() => useBoard.getState().reset([], 0, 1)} aria-label="Clear" className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-2">
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>
      {!disabled && (
        <div className="mt-3 flex justify-end">
          <Button variant="primary" onClick={send} disabled={!has || grading} data-testid="submit-board">
            Check my work
          </Button>
        </div>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <ReviewPage />
    </Suspense>
  );
}
