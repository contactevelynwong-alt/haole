"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence, Reorder } from "framer-motion";
import { ArrowRight, GripVertical, Plus, RefreshCcw, Trash2, Zap, Volume2, VolumeX, CalendarX2, Loader2, AlertTriangle } from "lucide-react";
import { TopNav } from "@/components/nav";
import { Orb } from "@/components/orb";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Segmented, Switch } from "@/components/ui/misc";
import { DropZone, UploadChips, useUploads, usePasteFiles, type UploadInfo } from "@/components/shared/uploads";
import { useSettings } from "@/lib/client/settings";
import { GOALS, LEVELS, STYLES, SUBJECTS, guessSubject, subjectOf, type PlanStep, type LessonOptions } from "@/shared/subjects";
import { cn } from "@/lib/utils";

type Step = PlanStep & { key: string };
let k = 0;
const withKey = (s: PlanStep): Step => ({ ...s, key: "k" + k++ });

const OPTS_KEY = "lumen-lesson-options";

function NewLesson() {
  const router = useRouter();
  const params = useSearchParams();
  const profile = useSettings((s) => s.profile);
  const settings = useSettings((s) => s.settings);
  const [topic, setTopic] = useState(params.get("topic") ?? "");
  const [subject, setSubject] = useState(params.get("subject") ?? "");
  const [title, setTitle] = useState("");
  const [steps, setSteps] = useState<Step[]>([]);
  const [planning, setPlanning] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [opts, setOpts] = useState<LessonOptions>(() => {
    const base: LessonOptions = { level: "High school", goal: "understand", style: "stepwise", pace: "normal", voice: true, mode: (params.get("mode") as any) ?? "normal" };
    try {
      const saved = JSON.parse(localStorage.getItem(OPTS_KEY) ?? "null");
      if (saved) Object.assign(base, saved, { mode: (params.get("mode") as any) ?? "normal" });
    } catch {}
    return base;
  });
  const initialUploads = useRef<UploadInfo[]>([]);
  if (!initialUploads.current.length && typeof window !== "undefined") {
    try {
      const ids = (params.get("u") ?? "").split(",").filter(Boolean);
      const saved: UploadInfo[] = JSON.parse(sessionStorage.getItem("lumen-pending-uploads") ?? "[]");
      initialUploads.current = saved.filter((u) => ids.includes(u.id));
    } catch {}
  }
  const up = useUploads(initialUploads.current);
  usePasteFiles(up.add);
  const reqId = useRef(0);

  useEffect(() => {
    if (profile.grade && LEVELS.includes(profile.grade as any)) setOpts((o) => ({ ...o, level: profile.grade }));
  }, [profile.grade]);
  useEffect(() => {
    try {
      const { mode, ...rest } = opts;
      localStorage.setItem(OPTS_KEY, JSON.stringify(rest));
    } catch {}
  }, [opts]);

  const plan = useCallback(async () => {
    if (!topic.trim() && !up.items.length) return;
    const id = ++reqId.current;
    setPlanning(true);
    setPlanError(null);
    try {
      const r = await fetch("/api/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ topic, level: opts.level, goal: opts.goal, style: opts.style, mode: opts.mode, uploadIds: up.items.map((u) => u.id) }) });
      const d = await r.json();
      if (id !== reqId.current) return;
      if (!r.ok) {
        if (d.code === "auth") window.dispatchEvent(new Event("lumen:auth-error"));
        throw new Error(d.error ?? "Couldn't plan the lesson");
      }
      setTitle(d.title);
      setSubject((s) => s || d.subject);
      if (d.subject) setSubject(d.subject);
      setSteps(d.steps.map(withKey));
    } catch (e: any) {
      if (id === reqId.current) setPlanError(e.message);
    } finally {
      if (id === reqId.current) setPlanning(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic, up.items, opts.level, opts.goal, opts.style, opts.mode]);

  // Plan automatically when we arrive with a topic or files.
  const autoPlanned = useRef(false);
  useEffect(() => {
    if (autoPlanned.current) return;
    if (params.get("topic") || initialUploads.current.length) {
      autoPlanned.current = true;
      plan();
    }
  }, [plan, params]);

  const start = async (withPlan = true) => {
    setStarting(true);
    const t = title || topic.slice(0, 48) || up.items[0]?.filename || "New lesson";
    const r = await fetch("/api/lessons", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: t, subject: subject || guessSubject(topic), topic: topic || `Work from the attached ${up.items.length > 1 ? "files" : "file"}`, plan: withPlan ? steps.map(({ key, ...s }) => s) : [], options: opts, uploadIds: up.items.map((u) => u.id) }),
    });
    const d = await r.json();
    try {
      sessionStorage.removeItem("lumen-pending-uploads");
    } catch {}
    router.push(`/lesson/${d.id}`);
  };

  const update = (key: string, patch: Partial<PlanStep>) => setSteps((s) => s.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const total = steps.reduce((a, s) => a + s.minutes, 0);
  const subj = subject ? subjectOf(subject) : null;
  const canStart = !!(topic.trim() || up.items.length);
  const missed = opts.mode === "missed_class";

  return (
    <div className="min-h-dvh pb-24">
      <TopNav />
      <main className="mx-auto grid max-w-6xl gap-8 px-5 pt-10 lg:grid-cols-[1fr_340px]">
        <div>
          <div className="flex items-center gap-2 text-sm text-muted">
            <Orb size={22} state={planning ? "thinking" : "idle"} /> New lesson
            {subj && (
              <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: subj.color, color: subj.ink }}>
                {subj.label}
              </span>
            )}
          </div>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight">{missed ? "Catch up on a missed class" : "What should we cover?"}</h1>

          <div className="mt-5 rounded-2xl border border-hairline bg-surface p-2 shadow-hair focus-within:border-accent/40">
            <Textarea
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  plan();
                }
              }}
              rows={2}
              placeholder={missed ? "What did the class cover? e.g. 'Chapter 5: related rates, we did the ladder problem'" : subj ? `Anything in ${subj.label} — e.g. ${SUBJECT_EXAMPLE[subj.key] ?? "a topic you're stuck on"}` : "e.g. How do I find the derivative of x²?"}
              aria-label="Topic"
              className="resize-none border-0 bg-transparent text-[16px] shadow-none focus:ring-0 focus-visible:outline-none"
              data-testid="new-topic"
            />
            <div className="flex flex-wrap items-center gap-2 px-2 pb-1">
              <UploadChips items={up.items} onRemove={up.remove} />
              <div className="flex-1" />
              <Button variant="secondary" size="sm" onClick={plan} disabled={!canStart || planning}>
                {planning ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCcw className="size-3.5" />}
                {steps.length ? "Re-plan" : "Plan it"}
              </Button>
            </div>
          </div>
          <DropZone onFiles={up.add} busy={up.busy} compact className="mt-3" />
          {up.error && <p className="mt-2 text-xs text-danger">{up.error}</p>}

          {/* plan */}
          <section className="mt-8" aria-label="Lesson plan">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-semibold tracking-tight">Lesson plan</h2>
              {steps.length > 0 && <span className="text-sm text-muted">{steps.length} steps · about {total} min</span>}
            </div>
            {planError && (
              <div className="mt-4 flex items-start gap-2 rounded-2xl border border-danger/30 bg-surface p-4 text-sm" role="alert">
                <AlertTriangle className="mt-0.5 size-4 text-danger" />
                <div className="flex-1">{planError}</div>
                <Button size="sm" variant="ghost" onClick={plan}>
                  Retry
                </Button>
              </div>
            )}
            {planning && !steps.length ? (
              <div className="mt-4 space-y-2">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="skeleton h-[68px] rounded-2xl" style={{ animationDelay: `${i * 120}ms` }} />
                ))}
                <p className="pt-2 text-sm text-muted">Lumen is planning your lesson{up.items.length ? " from your files" : ""}…</p>
              </div>
            ) : steps.length ? (
              <>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} className="mt-4 h-11 text-base font-semibold" aria-label="Lesson title" />
                <Reorder.Group axis="y" values={steps} onReorder={setSteps} className={cn("mt-3 space-y-2", planning && "opacity-50")} data-testid="plan-steps">
                  <AnimatePresence initial={false}>
                    {steps.map((s, i) => (
                      <Reorder.Item key={s.key} value={s} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="group flex items-start gap-3 rounded-2xl border border-hairline bg-surface p-3 shadow-hair">
                        <GripVertical className="mt-2 size-4 shrink-0 cursor-grab text-faint active:cursor-grabbing" aria-hidden />
                        <span className="mt-1.5 grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent">{i + 1}</span>
                        <div className="min-w-0 flex-1">
                          <input value={s.title} onChange={(e) => update(s.key, { title: e.target.value })} className="w-full bg-transparent py-1 text-[15px] font-medium outline-none" aria-label={`Step ${i + 1} title`} />
                          <input value={s.why} onChange={(e) => update(s.key, { why: e.target.value })} placeholder="Why this matters" className="w-full bg-transparent text-xs text-muted outline-none" aria-label={`Step ${i + 1} note`} />
                        </div>
                        <label className="mt-1 flex items-center gap-1 text-xs text-muted">
                          <input type="number" min={1} max={60} value={s.minutes} onChange={(e) => update(s.key, { minutes: Math.max(1, +e.target.value || 1) })} className="w-10 rounded-lg bg-surface-2 px-1.5 py-1 text-right tabular-nums outline-none" aria-label={`Step ${i + 1} minutes`} />
                          min
                        </label>
                        <button onClick={() => setSteps((x) => x.filter((y) => y.key !== s.key))} aria-label={`Remove step ${i + 1}`} className="mt-1 grid size-7 place-items-center rounded-lg text-faint opacity-0 transition hover:bg-surface-2 hover:text-danger group-hover:opacity-100 focus:opacity-100">
                          <Trash2 className="size-4" />
                        </button>
                      </Reorder.Item>
                    ))}
                  </AnimatePresence>
                </Reorder.Group>
                {steps.length < 8 && (
                  <button onClick={() => setSteps((x) => [...x, withKey({ title: "New step", minutes: 5, why: "" })])} className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-hairline py-3 text-sm text-muted transition hover:border-accent/40 hover:text-accent">
                    <Plus className="size-4" /> Add a step
                  </button>
                )}
              </>
            ) : (
              <div className="mt-4 rounded-2xl border border-dashed border-hairline p-6 text-sm text-muted">Tell Lumen what you want to learn (or drop a file) and it will sketch a 3–8 step plan you can edit. Or skip planning and just start.</div>
            )}
          </section>
        </div>

        {/* options */}
        <aside className="space-y-5 lg:pt-10">
          <div className="rounded-2xl border border-hairline bg-surface p-5 shadow-hair">
            <h2 className="text-sm font-semibold">Options</h2>
            <Field label="Level">
              <select value={opts.level} onChange={(e) => setOpts({ ...opts, level: e.target.value })} className="h-10 w-full rounded-xl border border-hairline bg-paper px-3 text-sm outline-none focus:border-accent" aria-label="Level">
                {LEVELS.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </Field>
            <Field label="Goal">
              <div className="grid grid-cols-2 gap-1.5">
                {GOALS.map((g) => (
                  <Pill key={g.key} on={opts.goal === g.key} onClick={() => setOpts({ ...opts, goal: g.key })}>
                    {g.label}
                  </Pill>
                ))}
              </div>
            </Field>
            <Field label="Style">
              <div className="flex flex-wrap gap-1.5">
                {STYLES.map((g) => (
                  <Pill key={g.key} on={opts.style === g.key} onClick={() => setOpts({ ...opts, style: g.key })}>
                    {g.label}
                  </Pill>
                ))}
              </div>
            </Field>
            <Field label="Pace">
              <Segmented value={opts.pace} onChange={(p) => setOpts({ ...opts, pace: p })} options={[{ value: "slow", label: "Slow" }, { value: "normal", label: "Normal" }, { value: "fast", label: "Fast" }]} />
            </Field>
            <div className="mt-4 space-y-3 border-t border-hairline pt-4">
              <label className="flex items-center justify-between gap-3 text-sm">
                <span className="flex items-center gap-2">{opts.voice ? <Volume2 className="size-4 text-muted" /> : <VolumeX className="size-4 text-muted" />} Voice</span>
                <Switch checked={opts.voice} onCheckedChange={(v) => setOpts({ ...opts, voice: v })} aria-label="Voice" />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm">
                <span className="flex items-center gap-2">
                  <CalendarX2 className="size-4 text-muted" /> I missed a class
                </span>
                <Switch checked={missed} onCheckedChange={(v) => setOpts({ ...opts, mode: v ? "missed_class" : "normal" })} aria-label="Missed-class mode" />
              </label>
            </div>
          </div>
          <div className="sticky top-20 space-y-2">
            <Button variant="primary" size="lg" className="w-full" disabled={!canStart || starting || planning} onClick={() => start(true)} data-testid="start-lesson">
              {starting ? <Loader2 className="size-4 animate-spin" /> : null}
              Start lesson <ArrowRight className="size-4" />
            </Button>
            <Button variant="ghost" size="md" className="w-full" disabled={!canStart || starting} onClick={() => start(false)} data-testid="start-now">
              <Zap className="size-4" /> Skip the plan — start now
            </Button>
            {!settings.voiceEnabled && <p className="text-center text-xs text-muted">Voice is off in Settings.</p>}
          </div>
        </aside>
      </main>
    </div>
  );
}

const SUBJECT_EXAMPLE: Record<string, string> = {
  math: "solving systems of equations",
  physics: "projectile motion",
  chemistry: "balancing redox reactions",
  biology: "how mitosis works",
  economics: "price elasticity of demand",
  cs: "how recursion works",
  history: "causes of World War I",
  english: "writing a strong thesis",
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-4">
      <div className="mb-1.5 text-xs font-medium text-muted">{label}</div>
      {children}
    </div>
  );
}
function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={on} className={cn("rounded-xl border px-3 py-1.5 text-[13px] font-medium transition", on ? "border-accent bg-accent-soft text-accent" : "border-hairline text-ink hover:bg-surface-2")}>
      {children}
    </button>
  );
}

export default function Page() {
  return (
    <Suspense>
      <NewLesson />
    </Suspense>
  );
}
