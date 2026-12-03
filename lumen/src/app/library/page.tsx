"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Search, Trash2, Clock, Library as LibIcon } from "lucide-react";
import { TopNav } from "@/components/nav";
import { Mixed } from "@/components/board/math";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { SUBJECTS, subjectOf } from "@/shared/subjects";
import { cn, timeAgo } from "@/lib/utils";

interface Row {
  id: string;
  title: string;
  subject: string;
  topic: string;
  status: string;
  plan: { title: string }[];
  completedSteps: number[];
  updatedAt: number;
  minutes: number;
  thumbnail: string | null;
}

export default function Library() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState("");
  const [subject, setSubject] = useState("all");
  const [del, setDel] = useState<Row | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      fetch(`/api/lessons?q=${encodeURIComponent(q)}&subject=${subject}`)
        .then((r) => r.json())
        .then(setRows);
    }, 150);
    return () => clearTimeout(t);
  }, [q, subject]);

  const remove = async () => {
    if (!del) return;
    await fetch(`/api/lessons/${del.id}`, { method: "DELETE" });
    setRows((r) => r?.filter((x) => x.id !== del.id) ?? null);
    setDel(null);
  };

  return (
    <div className="min-h-dvh pb-24">
      <TopNav />
      <main className="mx-auto max-w-6xl px-5 pt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Library</h1>
            <p className="mt-1 text-sm text-muted">Every lesson, with its study guide, board, replay and flashcards.</p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search lessons" className="pl-9" aria-label="Search lessons" />
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by subject">
          {[{ key: "all", label: "All" }, ...SUBJECTS].map((s) => (
            <button key={s.key} role="tab" aria-selected={subject === s.key} onClick={() => setSubject(s.key)} className={cn("rounded-full px-3 py-1.5 text-[13px] font-medium transition", subject === s.key ? "bg-ink text-paper" : "text-muted hover:bg-surface hover:text-ink")}>
              {s.label}
            </button>
          ))}
        </div>

        {!rows ? (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="skeleton h-56 rounded-2xl" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="mt-16 flex flex-col items-center text-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent">
              <LibIcon className="size-6" />
            </span>
            <h2 className="mt-4 font-semibold">{q || subject !== "all" ? "No lessons match" : "No lessons yet"}</h2>
            <p className="mt-1 max-w-sm text-sm text-muted">{q || subject !== "all" ? "Try a different search or subject." : "Start a lesson from Home. When you finish, its study guide and flashcards land here."}</p>
            <Link href="/" className="mt-5">
              <Button variant="primary">Start a lesson</Button>
            </Link>
          </div>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="library-grid">
            {rows.map((l) => {
              const s = subjectOf(l.subject);
              return (
                <div key={l.id} className="group relative overflow-hidden rounded-2xl border border-hairline bg-surface shadow-hair transition hover:-translate-y-0.5 hover:shadow-soft">
                  <Link href={`/library/${l.id}`} className="block">
                    <div className="relative h-32 overflow-hidden" style={{ background: s.color }}>
                      {l.thumbnail ? <img src={l.thumbnail} alt="" className="h-full w-full object-cover object-left-top" /> : <span className="absolute inset-0 grid place-items-center text-5xl opacity-40" style={{ color: s.ink }}>{s.emoji}</span>}
                      <span className="absolute left-3 top-3 rounded-full bg-surface/90 px-2 py-0.5 text-[11px] font-semibold backdrop-blur" style={{ color: s.ink }}>
                        {s.label}
                      </span>
                      {l.status === "completed" && <span className="absolute right-3 top-3 rounded-full bg-success px-2 py-0.5 text-[11px] font-semibold text-white">Study guide</span>}
                    </div>
                    <div className="p-4">
                      <h2 className="line-clamp-1 font-semibold">
                        <Mixed text={l.title} />
                      </h2>
                      <p className="mt-1 line-clamp-1 text-xs text-muted">{l.topic}</p>
                      <div className="mt-3 flex items-center gap-3 text-xs text-muted">
                        <span>{timeAgo(l.updatedAt)}</span>
                        <span className="flex items-center gap-1">
                          <Clock className="size-3" />
                          {Math.round(l.minutes)} min
                        </span>
                        {l.plan.length > 0 && (
                          <span>
                            {l.completedSteps.length}/{l.plan.length} steps
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                  <button onClick={() => setDel(l)} aria-label={`Delete ${l.title}`} className="absolute bottom-3 right-3 grid size-8 place-items-center rounded-lg text-faint opacity-0 transition hover:bg-surface-2 hover:text-danger group-hover:opacity-100 focus:opacity-100">
                    <Trash2 className="size-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </main>
      <Dialog open={!!del} onOpenChange={(o) => !o && setDel(null)}>
        <DialogContent title="Delete this lesson?" description="Its board, transcript, study guide and flashcards will be removed. This can't be undone.">
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDel(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={remove}>
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
