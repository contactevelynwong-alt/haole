"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowRight, Mic, Paperclip, Flame, Clock, Layers, Sparkles, Camera, BookOpenCheck, CalendarX2, Zap, ChevronRight } from "lucide-react";
import { TopNav } from "@/components/nav";
import { Orb } from "@/components/orb";
import { Mixed } from "@/components/board/math";
import { Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Tip } from "@/components/ui/misc";
import { DropZone, UploadChips, useDictation, usePasteFiles, useUploads } from "@/components/shared/uploads";
import { useSettings } from "@/lib/client/settings";
import { SUBJECTS, subjectOf } from "@/shared/subjects";
import { cn, timeAgo } from "@/lib/utils";

interface HomeData {
  profile: { name: string } | null;
  lessons: { id: string; title: string; subject: string; plan: { title: string }[]; completedSteps: number[]; status: string; updatedAt: number; thumbnail: string | null; minutes: number }[];
  due: number;
  streak: number;
  week: { day: string; minutes: number }[];
  weekMinutes: number;
}

const CHIPS: { label: string; icon: any; topic?: string; mode?: string; upload?: boolean }[] = [
  { label: "Derivatives from scratch", icon: Sparkles, topic: "Teach me how to find the derivative of x squared" },
  { label: "Help with a homework photo", icon: Camera, mode: "homework", upload: true },
  { label: "I missed a class", icon: CalendarX2, mode: "missed_class" },
  { label: "Photosynthesis, visually", icon: Zap, topic: "Explain photosynthesis visually" },
  { label: "Practice quadratics", icon: BookOpenCheck, topic: "Give me practice solving quadratic equations by factoring", mode: "practice" },
];

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function Home() {
  const router = useRouter();
  const [data, setData] = useState<HomeData | null>(null);
  const [topic, setTopic] = useState("");
  const [mode, setMode] = useState<string | undefined>();
  const [nameDraft, setNameDraft] = useState("");
  const name = useSettings((s) => s.profile.name);
  const updateProfile = useSettings((s) => s.updateProfile);
  const up = useUploads();
  usePasteFiles(up.add);
  const dict = useDictation((t) => setTopic(t));

  useEffect(() => {
    fetch("/api/home")
      .then((r) => r.json())
      .then(setData)
      .catch(() => {});
  }, []);

  const go = useCallback(
    (t = topic, m = mode) => {
      if (!t.trim() && !up.items.length) return;
      const q = new URLSearchParams();
      if (t.trim()) q.set("topic", t.trim());
      if (m) q.set("mode", m);
      if (up.items.length) {
        q.set("u", up.items.map((u) => u.id).join(","));
        try {
          sessionStorage.setItem("lumen-pending-uploads", JSON.stringify(up.items.map(({ preview, ...u }) => u)));
        } catch {}
      }
      router.push(`/lesson/new?${q}`);
    },
    [topic, mode, up.items, router],
  );

  const placeholder = mode === "missed_class" ? "What did your class cover? (or drop the slides)" : mode === "homework" ? "Drop a photo of the problem — or type it here" : "Teach me how to find the derivative of x²…";

  return (
    <div className="min-h-dvh pb-24">
      <TopNav />
      <main className="mx-auto max-w-5xl px-5">
        {/* hero */}
        <section className="pt-12 sm:pt-16">
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-3">
            <Orb size={36} state="idle" />
            <p className="text-[15px] text-muted" data-testid="greeting">
              {greeting()}
              {name ? `, ${name}` : ""}.
            </p>
          </motion.div>
          <motion.h1 initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="mt-4 text-[34px] font-semibold leading-tight tracking-tight sm:text-[44px]">
            What do you want to learn?
          </motion.h1>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="mt-6 rounded-[24px] border border-hairline bg-surface p-2 shadow-soft focus-within:border-accent/40 focus-within:shadow-lift">
            <Textarea
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  go();
                }
              }}
              onDrop={(e) => {
                if (e.dataTransfer.files.length) {
                  e.preventDefault();
                  up.add([...e.dataTransfer.files]);
                }
              }}
              rows={2}
              placeholder={placeholder}
              aria-label="What do you want to learn?"
              className="min-h-[72px] resize-none border-0 bg-transparent px-4 pt-3 text-[17px] shadow-none focus:ring-0 focus-visible:outline-none"
              data-testid="topic-input"
              autoFocus
            />
            <div className="flex items-center gap-2 px-2 pb-1">
              {dict.supported && (
                <Tip label={dict.on ? "Stop dictation" : "Say it"}>
                  <button onClick={dict.toggle} aria-label="Dictate" className={cn("grid size-9 place-items-center rounded-xl transition", dict.on ? "accent-gradient breathe text-white" : "text-muted hover:bg-surface-2 hover:text-ink")}>
                    <Mic className="size-[18px]" />
                  </button>
                </Tip>
              )}
              <Tip label="Attach a photo, PDF or notes">
                <label className="grid size-9 cursor-pointer place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink">
                  <Paperclip className="size-[18px]" />
                  <input type="file" multiple className="hidden" accept="image/*,.pdf,.docx,.txt,.md" onChange={(e) => e.target.files && up.add([...e.target.files])} aria-label="Attach files" />
                </label>
              </Tip>
              {mode && (
                <button onClick={() => setMode(undefined)} className="rounded-lg bg-accent-soft px-2 py-1 text-xs font-medium text-accent">
                  {mode === "missed_class" ? "Missed-class catch-up" : mode === "homework" ? "Homework help" : "Practice"} ✕
                </button>
              )}
              <div className="flex-1" />
              <Button variant="primary" size="md" onClick={() => go()} disabled={!topic.trim() && !up.items.length} data-testid="start-button">
                Plan my lesson <ArrowRight className="size-4" />
              </Button>
            </div>
            {(up.items.length > 0 || up.error) && (
              <div className="px-3 pb-2 pt-1">
                <UploadChips items={up.items} onRemove={up.remove} />
                {up.error && <p className="mt-1 text-xs text-danger">{up.error}</p>}
              </div>
            )}
          </motion.div>

          <div className="mt-4 flex flex-wrap gap-2">
            {CHIPS.map((c) => (
              <button
                key={c.label}
                onClick={() => {
                  setMode(c.mode);
                  if (c.topic) go(c.topic, c.mode);
                  else if (c.upload) document.querySelector<HTMLInputElement>("[data-testid=file-input]")?.click();
                  else document.querySelector<HTMLTextAreaElement>("[data-testid=topic-input]")?.focus();
                }}
                className="flex items-center gap-2 rounded-full border border-hairline bg-surface px-3.5 py-2 text-[13px] font-medium text-ink shadow-hair transition hover:-translate-y-px hover:border-accent/40 hover:shadow-soft"
              >
                <c.icon className="size-3.5 text-accent" />
                {c.label}
              </button>
            ))}
          </div>

          <DropZone onFiles={up.add} busy={up.busy} className="mt-5" />
        </section>

        {/* name prompt */}
        {data && !name && (
          <section className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-hairline bg-surface p-4 text-sm">
            <span className="text-muted">What should Lumen call you?</span>
            <input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && nameDraft.trim() && updateProfile({ name: nameDraft.trim() })} placeholder="Your first name" className="h-9 rounded-xl border border-hairline bg-paper px-3 outline-none focus:border-accent" aria-label="Your name" />
            <Button size="sm" variant="secondary" disabled={!nameDraft.trim()} onClick={() => updateProfile({ name: nameDraft.trim() })}>
              Save
            </Button>
          </section>
        )}

        {/* stats */}
        <section className="mt-10 grid gap-3 sm:grid-cols-3" aria-label="Your progress">
          <Link href="/review" className="group rounded-2xl border border-hairline bg-surface p-4 shadow-hair transition hover:shadow-soft" data-testid="due-card">
            <div className="flex items-center gap-2 text-xs font-medium text-muted">
              <Layers className="size-4 text-accent" /> Due for review
            </div>
            <div className="mt-2 flex items-end justify-between">
              <span className="text-3xl font-semibold tabular-nums">{data ? data.due : "–"}</span>
              <span className="flex items-center gap-1 text-xs font-medium text-accent opacity-0 transition group-hover:opacity-100">
                Review now <ChevronRight className="size-3.5" />
              </span>
            </div>
            <p className="mt-1 text-xs text-muted">{data?.due ? "cards ready — about " + Math.max(1, Math.round(data.due * 0.25)) + " min" : "You're all caught up"}</p>
          </Link>
          <div className="rounded-2xl border border-hairline bg-surface p-4 shadow-hair">
            <div className="flex items-center gap-2 text-xs font-medium text-muted">
              <Flame className="size-4 text-[#F76B15]" /> Streak
            </div>
            <div className="mt-2 text-3xl font-semibold tabular-nums">
              {data ? data.streak : "–"} <span className="text-base font-medium text-muted">{data?.streak === 1 ? "day" : "days"}</span>
            </div>
            <p className="mt-1 text-xs text-muted">{data?.streak ? "Keep it going today" : "Learn something today to start one"}</p>
          </div>
          <div className="rounded-2xl border border-hairline bg-surface p-4 shadow-hair">
            <div className="flex items-center gap-2 text-xs font-medium text-muted">
              <Clock className="size-4 text-success" /> This week
            </div>
            <div className="mt-2 flex items-end justify-between gap-3">
              <span className="text-3xl font-semibold tabular-nums">
                {data ? data.weekMinutes : "–"} <span className="text-base font-medium text-muted">min</span>
              </span>
              <div className="flex h-9 items-end gap-1" aria-hidden>
                {(data?.week ?? Array(7).fill({ minutes: 0 })).map((d, i) => {
                  const max = Math.max(10, ...(data?.week ?? []).map((x) => x.minutes));
                  return <span key={i} className={cn("w-2 rounded-full", d.minutes ? "accent-gradient" : "bg-surface-2")} style={{ height: `${Math.max(4, (d.minutes / max) * 36)}px` }} />;
                })}
              </div>
            </div>
            <p className="mt-1 text-xs text-muted">Minutes learning</p>
          </div>
        </section>

        {/* continue */}
        <section className="mt-10">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold tracking-tight">Continue learning</h2>
            <Link href="/library" className="text-sm font-medium text-accent hover:underline">
              Library
            </Link>
          </div>
          {!data ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="skeleton h-48 rounded-2xl" />
              ))}
            </div>
          ) : data.lessons.length === 0 ? (
            <div className="mt-4 flex items-center gap-4 rounded-2xl border border-dashed border-hairline p-6 text-sm text-muted">
              <Orb size={28} />
              Your lessons will show up here. Ask Lumen anything above to start the first one.
            </div>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.lessons.map((l) => {
                const s = subjectOf(l.subject);
                const pct = l.plan.length ? Math.round((l.completedSteps.length / l.plan.length) * 100) : 0;
                return (
                  <Link key={l.id} href={l.status === "completed" ? `/library/${l.id}` : `/lesson/${l.id}`} className="group overflow-hidden rounded-2xl border border-hairline bg-surface shadow-hair transition hover:-translate-y-0.5 hover:shadow-soft" data-testid="lesson-card">
                    <div className="relative h-28 overflow-hidden" style={{ background: s.color }}>
                      {l.thumbnail ? <img src={l.thumbnail} alt="" className="h-full w-full object-cover object-left-top opacity-90 transition group-hover:scale-[1.02]" /> : <span className="absolute inset-0 grid place-items-center text-4xl opacity-40" style={{ color: s.ink }}>{s.emoji}</span>}
                      <span className="absolute left-3 top-3 rounded-full bg-surface/90 px-2 py-0.5 text-[11px] font-semibold backdrop-blur" style={{ color: s.ink }}>
                        {s.label}
                      </span>
                    </div>
                    <div className="p-4">
                      <h3 className="line-clamp-1 font-semibold">
                        <Mixed text={l.title} />
                      </h3>
                      <div className="mt-1 text-xs text-muted">
                        {l.status === "completed" ? "Completed" : l.plan[l.completedSteps.length] ? `Next: ${l.plan[l.completedSteps.length].title}` : "In progress"} · {timeAgo(l.updatedAt)}
                      </div>
                      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2">
                        <div className="accent-gradient h-full rounded-full" style={{ width: `${l.status === "completed" ? 100 : Math.max(4, pct)}%` }} />
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* subjects */}
        <section className="mt-10">
          <h2 className="text-lg font-semibold tracking-tight">Pick a subject</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {SUBJECTS.filter((s) => s.key !== "other").map((s) => (
              <Link key={s.key} href={`/lesson/new?subject=${s.key}`} className="group flex items-center gap-3 rounded-2xl border border-hairline bg-surface p-3 shadow-hair transition hover:-translate-y-0.5 hover:shadow-soft">
                <span className="grid size-10 place-items-center rounded-xl text-lg font-semibold" style={{ background: s.color, color: s.ink }}>
                  {s.emoji}
                </span>
                <span className="text-sm font-medium">{s.label}</span>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
