"use client";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft, Play, Pause, Printer, Download, Sparkles, Loader2, Trash2, Plus, Pencil, Check, RotateCcw, ListChecks, Lightbulb, AlertTriangle, Sigma, ArrowRight, Clock, Layers, FileImage, FileText } from "lucide-react";
import { TopNav } from "@/components/nav";
import { Whiteboard } from "@/components/board/whiteboard";
import { Mixed, MathView } from "@/components/board/math";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Segmented, Badge } from "@/components/ui/misc";
import { useBoard } from "@/lib/client/board-store";
import { exportBoard } from "@/lib/client/snapshot";
import { formatInterval } from "@/shared/fsrs";
import { subjectOf } from "@/shared/subjects";
import type { AnyBoardObject } from "@/shared/board";
import { cn, timeAgo } from "@/lib/utils";

interface Guide {
  summary: string;
  keyIdeas: string[];
  formulas: { latex: string; meaning: string }[];
  workedExample?: { problem: string; steps: string[] };
  commonMistakes: string[];
  nextUp: string;
}
interface Card {
  id: string;
  front: string;
  back: string;
  due: number;
  reps: number;
  state: string;
}
interface Quiz {
  id: string;
  questions: any[];
  answers: any[];
  feedback: any[];
  score: number | null;
  createdAt: number;
}
interface Data {
  lesson: { id: string; title: string; subject: string; topic: string; status: string; minutes: number; createdAt: number; updatedAt: number; plan: { title: string }[]; completedSteps: number[] };
  guide: Guide | null;
  flashcards: Card[];
  quizzes: Quiz[];
  messages: { role: string; text: string; createdAt: number }[];
  objects: (AnyBoardObject & { deletedAt?: number | null; duration?: number | null })[];
}

type Tab = "guide" | "board" | "cards" | "quizzes";

export default function LessonDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<Data | null>(null);
  const [missing, setMissing] = useState(false);
  const [tab, setTab] = useState<Tab>("guide");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      fetch(`/api/lessons/${id}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d: Data) => {
          setData(d);
          return d;
        })
        .catch(() => setMissing(true)),
    [id],
  );
  useEffect(() => {
    load().then((d) => d && !d.guide && setTab(d.objects.length ? "board" : "guide"));
  }, [load]);

  const generate = async () => {
    setGenerating(true);
    setGenError(null);
    const r = await fetch(`/api/lessons/${id}/summary`, { method: "POST" });
    if (!r.ok) setGenError((await r.json().catch(() => ({}))).error ?? "Couldn't write the study guide.");
    await load();
    setGenerating(false);
    setTab("guide");
  };

  if (missing)
    return (
      <div className="min-h-dvh">
        <TopNav />
        <main className="mx-auto max-w-3xl px-5 pt-20 text-center">
          <h1 className="text-xl font-semibold">Lesson not found</h1>
          <Link href="/library" className="mt-3 inline-block text-accent hover:underline">
            Back to Library
          </Link>
        </main>
      </div>
    );

  const s = subjectOf(data?.lesson.subject);
  return (
    <div className="min-h-dvh pb-24">
      <div data-noprint>
        <TopNav />
      </div>
      <main className="mx-auto max-w-5xl px-5 pt-8">
        <div data-noprint>
          <Link href="/library" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
            <ArrowLeft className="size-4" /> Library
          </Link>
        </div>
        {!data ? (
          <div className="mt-6 space-y-3">
            <div className="skeleton h-9 w-2/3" />
            <div className="skeleton h-5 w-1/3" />
            <div className="skeleton mt-6 h-72" />
          </div>
        ) : (
          <>
            <header className="mt-4 flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <Badge style={{ background: s.color, color: s.ink }}>{s.label}</Badge>
                  <span className="text-xs text-muted">
                    {new Date(data.lesson.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })} · {Math.max(1, Math.round(data.lesson.minutes))} min
                  </span>
                </div>
                <h1 className="mt-2 text-3xl font-semibold tracking-tight" data-testid="detail-title">
                  <Mixed text={data.lesson.title} />
                </h1>
                <p className="mt-1 text-sm text-muted">{data.lesson.topic}</p>
              </div>
              <div className="flex gap-2" data-noprint>
                <Link href={`/lesson/${id}`}>
                  <Button variant="secondary">
                    {data.lesson.status === "completed" ? "Reopen lesson" : "Continue lesson"} <ArrowRight className="size-4" />
                  </Button>
                </Link>
                <Link href={`/review?lesson=${id}`}>
                  <Button variant="primary">
                    <Sparkles className="size-4" /> Quiz me
                  </Button>
                </Link>
              </div>
            </header>

            <div className="mt-6 flex gap-1 border-b border-hairline" role="tablist" data-noprint>
              {(
                [
                  ["guide", "Study guide", FileText],
                  ["board", "Board & replay", Play],
                  ["cards", `Flashcards (${data.flashcards.length})`, Layers],
                  ["quizzes", `Quizzes (${data.quizzes.length})`, ListChecks],
                ] as const
              ).map(([k, label, Icon]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("relative flex items-center gap-2 px-3 py-2.5 text-sm font-medium transition", tab === k ? "text-ink" : "text-muted hover:text-ink")} data-testid={`tab-${k}`}>
                  <Icon className="size-4" />
                  {label}
                  {tab === k && <motion.span layoutId="tab-underline" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" />}
                </button>
              ))}
            </div>

            <div className="mt-6">
              {tab === "guide" && <GuideView guide={data.guide} title={data.lesson.title} generating={generating} error={genError} onGenerate={generate} />}
              {tab === "board" && <ReplayView data={data} />}
              {tab === "cards" && <CardsView lessonId={id} subject={data.lesson.subject} cards={data.flashcards} reload={load} />}
              {tab === "quizzes" && <QuizzesView lessonId={id} quizzes={data.quizzes} />}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

// ---------------- study guide ----------------
function GuideView({ guide, title, generating, error, onGenerate }: { guide: Guide | null; title: string; generating: boolean; error: string | null; onGenerate: () => void }) {
  if (!guide)
    return (
      <div className="rounded-2xl border border-dashed border-hairline p-8 text-center">
        <Sparkles className="mx-auto size-6 text-accent" />
        <h2 className="mt-3 font-semibold">No study guide yet</h2>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted">Lumen can turn this lesson's board and conversation into a one-page guide plus five flashcards.</p>
        {error && <p className="mt-3 text-sm text-danger">{error}</p>}
        <Button variant="primary" className="mt-5" onClick={onGenerate} disabled={generating} data-testid="generate-guide">
          {generating ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          {generating ? "Writing your study guide…" : "Write study guide"}
        </Button>
      </div>
    );
  return (
    <article className="print-sheet rounded-3xl border border-hairline bg-surface p-6 shadow-hair sm:p-10" data-testid="study-guide">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-accent">Study guide</div>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight">
            <Mixed text={title} />
          </h2>
        </div>
        <div className="flex gap-1" data-noprint>
          <Button variant="ghost" size="sm" onClick={onGenerate} disabled={generating}>
            {generating ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />} Regenerate
          </Button>
          <Button variant="secondary" size="sm" onClick={() => window.print()}>
            <Printer className="size-3.5" /> Save as PDF
          </Button>
        </div>
      </div>
      <p className="mt-4 text-[15px] leading-relaxed text-ink">
        <Mixed text={guide.summary} />
      </p>
      <Section icon={Lightbulb} title="Key ideas">
        <ul className="space-y-2">
          {guide.keyIdeas?.map((k, i) => (
            <li key={i} className="flex gap-3 text-[15px] leading-relaxed">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
              <Mixed text={k} />
            </li>
          ))}
        </ul>
      </Section>
      {guide.formulas?.length > 0 && (
        <Section icon={Sigma} title="Formulas">
          <div className="grid gap-3 sm:grid-cols-2">
            {guide.formulas.map((f, i) => (
              <div key={i} className="rounded-2xl bg-surface-2 p-4">
                <div className="overflow-x-auto text-lg">
                  <MathView latex={f.latex} />
                </div>
                <div className="mt-2 text-sm text-muted">
                  <Mixed text={f.meaning} />
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}
      {guide.workedExample?.problem && (
        <Section icon={Pencil} title="Worked example">
          <div className="rounded-2xl border border-hairline p-4">
            <div className="font-medium">
              <Mixed text={guide.workedExample.problem} />
            </div>
            <ol className="mt-3 space-y-2">
              {guide.workedExample.steps.map((st, i) => (
                <li key={i} className="flex gap-3 text-[15px]">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent">{i + 1}</span>
                  <span className="pt-0.5">
                    <Mixed text={st} />
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </Section>
      )}
      {guide.commonMistakes?.length > 0 && (
        <Section icon={AlertTriangle} title="Watch out for">
          <ul className="space-y-2">
            {guide.commonMistakes.map((k, i) => (
              <li key={i} className="flex gap-3 text-[15px] leading-relaxed">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-danger" />
                <Mixed text={k} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      {guide.nextUp && (
        <div className="mt-8 rounded-2xl bg-accent-soft p-4 text-sm text-ink">
          <span className="font-semibold text-accent">Next up: </span>
          <Mixed text={guide.nextUp} />
        </div>
      )}
    </article>
  );
}
function Section({ icon: Icon, title, children }: { icon: any; title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8 break-inside-avoid">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Icon className="size-4 text-accent" /> {title}
      </h3>
      {children}
    </section>
  );
}

// ---------------- replay ----------------
const GAP_CAP = 2500;

function ReplayView({ data }: { data: Data }) {
  const objs = useMemo(() => data.objects.map((o) => ({ ...o, deletedAt: o.deletedAt ?? null })).sort((a, b) => a.createdAt - b.createdAt), [data.objects]);
  // Compressed timeline: long idle gaps are capped so the replay keeps moving.
  const timeline = useMemo(() => {
    const ts = new Set<number>();
    for (const o of objs) {
      ts.add(o.createdAt);
      if (o.deletedAt) ts.add(o.deletedAt);
    }
    for (const m of data.messages) ts.add(m.createdAt);
    const real = [...ts].sort((a, b) => a - b);
    const virt = [0];
    for (let i = 1; i < real.length; i++) virt.push(virt[i - 1] + Math.min(real[i] - real[i - 1], GAP_CAP));
    return { real, virt, total: (virt[virt.length - 1] ?? 0) + 1500 };
  }, [objs, data.messages]);
  const realAt = useCallback(
    (v: number) => {
      const { real, virt } = timeline;
      if (!real.length) return Infinity;
      if (v >= timeline.total - 1) return Infinity;
      let i = 0;
      while (i + 1 < virt.length && virt[i + 1] <= v) i++;
      const next = real[i + 1] ?? real[i] + 1e9;
      return real[i] + Math.min(v - virt[i], next - real[i] - 1);
    },
    [timeline],
  );

  const [t, setT] = useState(timeline.total); // start on the final board
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<"1" | "1.5" | "2">("1");
  const shown = useRef<Set<string>>(new Set());
  const raf = useRef(0);

  const apply = useCallback(
    (v: number, animate: boolean) => {
      const r = realAt(v);
      const b = useBoard.getState();
      const vis = objs.filter((o) => o.createdAt <= r && (!o.deletedAt || o.deletedAt > r));
      const visIds = new Set(vis.map((o) => o.id));
      const latest = vis[vis.length - 1];
      if (latest && latest.page !== b.page) useBoard.setState({ page: latest.page });
      const gone = [...shown.current].filter((id) => !visIds.has(id));
      if (gone.length) b.tutorErase(gone);
      for (const o of vis) {
        if (shown.current.has(o.id)) continue;
        const { deletedAt, duration, ...clean } = o as any;
        b.tutorAdd(clean, animate && o.author === "tutor" ? { start: performance.now(), duration: Math.round((duration ?? 900) / Number(speed)) } : undefined);
        if (animate) {
          const cam = useBoard.getState().camera,
            vp = useBoard.getState().viewport;
          if (o.bbox.y + o.bbox.h > cam.y + vp.h / cam.zoom - 40 || o.bbox.y < cam.y) useBoard.getState().focusBox(o.bbox, true);
        }
      }
      shown.current = visIds;
    },
    [objs, realAt, speed],
  );

  useEffect(() => {
    useBoard.getState().reset([], 0, Math.max(1, ...objs.map((o) => o.page + 1)));
    useBoard.setState({ tool: "pan" });
    shown.current = new Set();
    apply(timeline.total, false);
    setTimeout(() => useBoard.getState().zoomToFit(), 80);
    return () => {
      cancelAnimationFrame(raf.current);
      useBoard.setState({ tool: "pen" });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [objs]);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) * Number(speed);
      last = now;
      setT((prev) => {
        const next = Math.min(timeline.total, prev + dt);
        apply(next, true);
        if (next >= timeline.total) setPlaying(false);
        return next;
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, speed, apply, timeline.total]);

  const play = () => {
    if (t >= timeline.total - 1) {
      useBoard.getState().reset([], 0, useBoard.getState().pages);
      shown.current = new Set();
      useBoard.getState().setCamera({ x: -40, y: 0, zoom: 1 });
      setT(0);
    }
    setPlaying(true);
  };
  const seek = (v: number) => {
    setPlaying(false);
    setT(v);
    apply(v, false);
  };

  const r = realAt(t);
  const caption = useMemo(() => {
    const ms = data.messages.filter((m) => m.createdAt <= r && m.role !== "system");
    return ms[ms.length - 1];
  }, [data.messages, r]);
  const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

  if (!objs.length)
    return <div className="rounded-2xl border border-dashed border-hairline p-8 text-center text-sm text-muted">Nothing was drawn in this lesson yet.</div>;

  return (
    <div>
      <div className="relative h-[62vh] min-h-[420px] overflow-hidden rounded-3xl border border-hairline shadow-hair">
        <Whiteboard readOnly />
        {caption && t < timeline.total - 1 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-6">
            <div className="max-w-2xl rounded-2xl bg-[rgba(20,20,26,0.78)] px-4 py-2 text-center text-[15px] text-white backdrop-blur-md">
              <span className="mr-1.5 text-white/60">{caption.role === "user" ? "You:" : "Lumen:"}</span>
              {caption.text.length > 220 ? caption.text.slice(0, 220) + "…" : caption.text}
            </div>
          </div>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3" data-testid="replay-controls">
        <Button variant="primary" size="icon" onClick={() => (playing ? setPlaying(false) : play())} aria-label={playing ? "Pause replay" : "Play replay"} data-testid="replay-play">
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </Button>
        <input type="range" min={0} max={timeline.total} step={50} value={t} onChange={(e) => seek(+e.target.value)} className="h-1.5 min-w-40 flex-1 cursor-pointer accent-[var(--accent)]" aria-label="Replay position" />
        <span className="w-24 text-right font-mono text-xs tabular-nums text-muted">
          {fmt(t)} / {fmt(timeline.total)}
        </span>
        <Segmented size="sm" value={speed} onChange={setSpeed} options={[{ value: "1", label: "1×" }, { value: "1.5", label: "1.5×" }, { value: "2", label: "2×" }]} />
        <div className="flex gap-1">
          <Button variant="ghost" size="sm" onClick={() => exportBoard("png", data.lesson.title)}>
            <FileImage className="size-3.5" /> PNG
          </Button>
          <Button variant="ghost" size="sm" onClick={() => exportBoard("pdf", data.lesson.title)}>
            <Download className="size-3.5" /> PDF
          </Button>
        </div>
      </div>
    </div>
  );
}

// ---------------- flashcards ----------------
function CardsView({ lessonId, subject, cards, reload }: { lessonId: string; subject: string; cards: Card[]; reload: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ front: "", back: "" });
  const [adding, setAdding] = useState(false);
  const save = async (id?: string) => {
    if (!draft.front.trim() || !draft.back.trim()) return;
    if (id) await fetch(`/api/flashcards/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(draft) });
    else await fetch(`/api/flashcards`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...draft, lessonId, subject }) });
    setEditing(null);
    setAdding(false);
    setDraft({ front: "", back: "" });
    reload();
  };
  const del = async (id: string) => {
    await fetch(`/api/flashcards/${id}`, { method: "DELETE" });
    reload();
  };
  const editor = (id?: string) => (
    <div className="space-y-2 rounded-2xl border border-accent/40 bg-surface p-4 shadow-soft">
      <Textarea value={draft.front} onChange={(e) => setDraft({ ...draft, front: e.target.value })} placeholder="Front (question) — $LaTeX$ works" aria-label="Front" autoFocus />
      <Textarea value={draft.back} onChange={(e) => setDraft({ ...draft, back: e.target.value })} placeholder="Back (answer)" aria-label="Back" />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => (setEditing(null), setAdding(false))}>
          Cancel
        </Button>
        <Button variant="primary" size="sm" onClick={() => save(id)}>
          <Check className="size-3.5" /> Save
        </Button>
      </div>
    </div>
  );
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-muted">Cards are scheduled with spaced repetition. Review them in Review.</p>
        <div className="flex gap-2">
          <Link href="/review">
            <Button variant="secondary" size="sm">
              Review due cards
            </Button>
          </Link>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setAdding(true);
              setDraft({ front: "", back: "" });
            }}
          >
            <Plus className="size-3.5" /> Add card
          </Button>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {adding && editor()}
        {cards.map((c) =>
          editing === c.id ? (
            <div key={c.id}>{editor(c.id)}</div>
          ) : (
            <div key={c.id} className="group relative rounded-2xl border border-hairline bg-surface p-4 shadow-hair" data-testid="flashcard">
              <div className="text-[15px] font-medium">
                <Mixed text={c.front} />
              </div>
              <div className="mt-2 border-t border-hairline pt-2 text-sm text-muted">
                <Mixed text={c.back} />
              </div>
              <div className="mt-3 flex items-center gap-1 text-[11px] text-faint">
                <Clock className="size-3" /> {c.due <= Date.now() ? "Due now" : `Due in ${formatInterval(c.due - Date.now())}`} · {c.reps} reviews
              </div>
              <div className="absolute right-2 top-2 flex gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                <button
                  onClick={() => {
                    setEditing(c.id);
                    setDraft({ front: c.front, back: c.back });
                  }}
                  aria-label="Edit card"
                  className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink"
                >
                  <Pencil className="size-3.5" />
                </button>
                <button onClick={() => del(c.id)} aria-label="Delete card" className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-danger">
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </div>
          ),
        )}
      </div>
      {!cards.length && !adding && <div className="rounded-2xl border border-dashed border-hairline p-8 text-center text-sm text-muted">No flashcards yet. End the lesson to get five automatically, or select something on the board and make one.</div>}
    </div>
  );
}

// ---------------- quizzes ----------------
function QuizzesView({ lessonId, quizzes }: { lessonId: string; quizzes: Quiz[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-muted">Every quiz you take on this lesson, with feedback.</p>
        <Link href={`/review?lesson=${lessonId}`}>
          <Button variant="primary" size="sm">
            <Sparkles className="size-3.5" /> New quiz
          </Button>
        </Link>
      </div>
      {!quizzes.length ? (
        <div className="rounded-2xl border border-dashed border-hairline p-8 text-center text-sm text-muted">No quizzes yet.</div>
      ) : (
        <div className="space-y-2">
          {quizzes.map((q) => {
            const answered = q.feedback.filter(Boolean).length;
            return (
              <div key={q.id} className="rounded-2xl border border-hairline bg-surface shadow-hair">
                <button onClick={() => setOpen(open === q.id ? null : q.id)} className="flex w-full items-center justify-between gap-3 p-4 text-left">
                  <div>
                    <div className="font-medium">{q.questions.length}-question quiz</div>
                    <div className="text-xs text-muted">
                      {timeAgo(q.createdAt)} · {answered}/{q.questions.length} answered
                    </div>
                  </div>
                  <span className={cn("rounded-full px-2.5 py-1 text-sm font-semibold tabular-nums", q.score == null ? "bg-surface-2 text-muted" : q.score >= 0.8 ? "bg-success/15 text-success" : q.score >= 0.5 ? "bg-[#E2A336]/15 text-[#B7811E]" : "bg-danger/10 text-danger")}>{q.score == null ? "—" : `${Math.round(q.score * 100)}%`}</span>
                </button>
                {open === q.id && (
                  <ol className="space-y-3 border-t border-hairline p-4">
                    {q.questions.map((qq, i) => (
                      <li key={i} className="text-sm">
                        <div className="font-medium">
                          {i + 1}. <Mixed text={qq.prompt} />
                        </div>
                        {q.answers[i] != null && (
                          <div className="mt-1 text-muted">
                            Your answer: <Mixed text={qq.kind === "mcq" ? String(qq.choices?.[Number(q.answers[i])] ?? q.answers[i]) : String(q.answers[i])} />
                          </div>
                        )}
                        {q.feedback[i] && (
                          <div className={cn("mt-1", q.feedback[i].correct ? "text-success" : "text-ink")}>
                            <Mixed text={q.feedback[i].feedback} />
                          </div>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
