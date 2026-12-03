"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Play, Mic, Download, Trash2, Loader2, CheckCircle2, AlertTriangle, RefreshCcw, Sun, Moon, Monitor } from "lucide-react";
import { TopNav } from "@/components/nav";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Segmented, Slider, Switch } from "@/components/ui/misc";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useSettings, type Settings } from "@/lib/client/settings";
import { tts, KOKORO_VOICES, bestSystemVoice } from "@/lib/client/tts";
import { mic } from "@/lib/client/stt";
import { LEVELS, STYLES } from "@/shared/subjects";
import { cn } from "@/lib/utils";

function useKokoro() {
  return useSyncExternalStore(
    (fn) => tts.subscribe(fn),
    () => `${tts.kokoroStatus}:${Math.round(tts.kokoroProgress * 100)}`,
    () => "idle:0",
  );
}

export default function SettingsPage() {
  const s = useSettings((x) => x.settings);
  const profile = useSettings((x) => x.profile);
  const update = useSettings((x) => x.update);
  const updateProfile = useSettings((x) => x.updateProfile);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [testing, setTesting] = useState(false);
  const [level, setLevel] = useState(0);
  const [health, setHealth] = useState<{ ok: boolean; error?: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [wipe, setWipe] = useState(false);
  const [notes, setNotes] = useState(profile.learnerNotes);
  const kokoro = useKokoro();
  const [kStatus, kPct] = kokoro.split(":");

  useEffect(() => setNotes(profile.learnerNotes), [profile.learnerNotes]);
  useEffect(() => {
    const load = () => setVoices(speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en")));
    if ("speechSynthesis" in window) {
      load();
      speechSynthesis.addEventListener("voiceschanged", load);
      return () => speechSynthesis.removeEventListener("voiceschanged", load);
    }
  }, []);
  useEffect(() => {
    navigator.mediaDevices?.enumerateDevices().then((d) => setMics(d.filter((x) => x.kind === "audioinput")));
    fetch("/api/health")
      .then((r) => r.json())
      .then(setHealth);
    if (s.ttsEngine === "kokoro") tts.loadKokoro();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!testing) return;
    let raf = 0;
    const loop = () => {
      setLevel(mic.level());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [testing]);
  useEffect(() => () => (testing ? mic.close() : undefined), [testing]);

  const preview = () => {
    tts.unlock();
    tts.stop();
    tts.speak(`Hi${profile.name ? " " + profile.name : ""}! I'm Lumen. Let's figure this out together, one step at a time.`);
  };
  const testMic = async () => {
    if (testing) {
      mic.close();
      setTesting(false);
      return;
    }
    try {
      mic.close();
      await mic.open();
      setTesting(true);
      navigator.mediaDevices.enumerateDevices().then((d) => setMics(d.filter((x) => x.kind === "audioinput")));
    } catch {
      setTesting(false);
    }
  };
  const recheck = async () => {
    setChecking(true);
    setHealth(await fetch("/api/health?force=1").then((r) => r.json()));
    setChecking(false);
  };
  const exportData = async () => {
    const blob = await fetch("/api/data").then((r) => r.blob());
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `lumen-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  const wipeAll = async () => {
    await fetch("/api/data", { method: "DELETE" });
    setWipe(false);
    location.href = "/";
  };

  return (
    <div className="min-h-dvh pb-24">
      <TopNav />
      <main className="mx-auto max-w-3xl px-5 pt-10">
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted">Everything stays on this computer.</p>

        <Card title="You">
          <Row label="Name">
            <Input defaultValue={profile.name} key={profile.name} onBlur={(e) => e.target.value !== profile.name && updateProfile({ name: e.target.value.trim() })} className="max-w-60" aria-label="Name" />
          </Row>
          <Row label="Level">
            <select value={profile.grade} onChange={(e) => updateProfile({ grade: e.target.value })} className="h-10 rounded-xl border border-hairline bg-paper px-3 text-sm outline-none focus:border-accent" aria-label="Level">
              {LEVELS.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </Row>
          <Row label="Learning style">
            <select value={profile.style} onChange={(e) => updateProfile({ style: e.target.value })} className="h-10 rounded-xl border border-hairline bg-paper px-3 text-sm outline-none focus:border-accent" aria-label="Learning style">
              {STYLES.map((l) => (
                <option key={l.key} value={l.key}>
                  {l.label}
                </option>
              ))}
            </select>
          </Row>
          <div className="pt-3">
            <div className="text-sm font-medium">What Lumen remembers about how you learn</div>
            <p className="text-xs text-muted">The tutor adds notes here when something works for you. Edit freely.</p>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== profile.learnerNotes && updateProfile({ learnerNotes: notes })} rows={3} className="mt-2" placeholder="e.g. Likes visual explanations; mixes up sin and cos." aria-label="Learner notes" />
          </div>
        </Card>

        <Card title="Appearance">
          <Row label="Theme">
            <Segmented<Settings["theme"]>
              value={s.theme}
              onChange={(theme) => update({ theme })}
              options={[
                { value: "light", label: <span className="flex items-center gap-1.5"><Sun className="size-3.5" />Paper</span> },
                { value: "dark", label: <span className="flex items-center gap-1.5"><Moon className="size-3.5" />Chalk</span> },
                { value: "system", label: <span className="flex items-center gap-1.5"><Monitor className="size-3.5" />Auto</span> },
              ]}
            />
          </Row>
          <Row label="Board background">
            <div className="flex gap-2">
              {(["blank", "dots", "grid", "lined"] as const).map((b) => (
                <button key={b} onClick={() => update({ boardBg: b })} aria-pressed={s.boardBg === b} aria-label={b} className={cn("h-12 w-16 rounded-xl border bg-board", b !== "blank" && `board-${b}`, s.boardBg === b ? "border-accent ring-2 ring-accent/30" : "border-hairline")} style={{ backgroundSize: b === "dots" ? "12px 12px" : "14px 14px" }} />
              ))}
            </div>
          </Row>
          <Row label="Reduce motion" hint="Board content appears instantly instead of being drawn.">
            <Switch checked={s.reducedMotion} onCheckedChange={(v) => update({ reducedMotion: v })} aria-label="Reduce motion" />
          </Row>
          <Row label="Captions" hint="Show the tutor's words on the board as it speaks.">
            <Switch checked={s.captions} onCheckedChange={(v) => update({ captions: v })} aria-label="Captions" />
          </Row>
        </Card>

        <Card title="Voice">
          <Row label="Tutor speaks">
            <Switch checked={s.voiceEnabled} onCheckedChange={(v) => update({ voiceEnabled: v })} aria-label="Tutor speaks" />
          </Row>
          <Row label="Voice engine" hint={s.ttsEngine === "kokoro" ? "Kokoro runs in your browser — free, private, natural. First use downloads ~90 MB." : "Your system's built-in voices. Instant, more robotic."}>
            <Segmented
              value={s.ttsEngine}
              onChange={(v) => {
                update({ ttsEngine: v });
                if (v === "kokoro") tts.loadKokoro();
              }}
              options={[
                { value: "kokoro", label: "Kokoro (natural)" },
                { value: "system", label: "System" },
              ]}
            />
          </Row>
          {s.ttsEngine === "kokoro" ? (
            <Row label="Kokoro voice" hint={kStatus === "ready" ? "Loaded and ready." : kStatus === "loading" ? `Downloading the voice model… ${kPct}%` : kStatus === "error" ? "Couldn't load Kokoro here; using the system voice instead." : ""}>
              <div className="flex items-center gap-2">
                {kStatus === "loading" && <Loader2 className="size-4 animate-spin text-muted" />}
                {kStatus === "ready" && <CheckCircle2 className="size-4 text-success" />}
                {kStatus === "error" && <AlertTriangle className="size-4 text-danger" />}
                <select value={s.kokoroVoice} onChange={(e) => update({ kokoroVoice: e.target.value })} className="h-10 rounded-xl border border-hairline bg-paper px-3 text-sm outline-none focus:border-accent" aria-label="Kokoro voice">
                  {KOKORO_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </Row>
          ) : (
            <Row label="System voice">
              <select value={s.systemVoice} onChange={(e) => update({ systemVoice: e.target.value })} className="h-10 max-w-64 rounded-xl border border-hairline bg-paper px-3 text-sm outline-none focus:border-accent" aria-label="System voice">
                <option value="">Best available ({bestSystemVoice(voices)?.name ?? "default"})</option>
                {voices.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name}
                  </option>
                ))}
              </select>
            </Row>
          )}
          <Row label={`Speaking rate · ${s.voiceRate.toFixed(2)}×`}>
            <Slider className="w-48" min={0.75} max={1.4} step={0.05} value={[s.voiceRate]} onValueChange={([v]) => update({ voiceRate: v })} aria-label="Speaking rate" />
          </Row>
          <div className="pt-3">
            <Button variant="secondary" size="sm" onClick={preview}>
              <Play className="size-3.5" /> Preview voice
            </Button>
          </div>
        </Card>

        <Card title="Microphone">
          <Row label="Input device">
            <select value={s.micDeviceId} onChange={(e) => (update({ micDeviceId: e.target.value }), mic.close(), setTesting(false))} className="h-10 max-w-64 rounded-xl border border-hairline bg-paper px-3 text-sm outline-none focus:border-accent" aria-label="Microphone">
              <option value="">System default</option>
              {mics
                .filter((m) => m.deviceId && m.deviceId !== "default")
                .map((m) => (
                  <option key={m.deviceId} value={m.deviceId}>
                    {m.label || "Microphone"}
                  </option>
                ))}
            </select>
          </Row>
          <Row label="Talking mode" hint={s.listenMode === "always" ? "Mic stays on; just talk — you can interrupt the tutor anytime. Headphones recommended." : "Hold Space (or the mic button) while you talk."}>
            <Segmented
              value={s.listenMode}
              onChange={(v) => update({ listenMode: v })}
              options={[
                { value: "always", label: "Always listening" },
                { value: "push", label: "Push to talk" },
              ]}
            />
          </Row>
          <Row label="Test">
            <div className="flex items-center gap-3">
              <div className="h-2 w-40 overflow-hidden rounded-full bg-surface-2" aria-label="Mic level">
                <div className="accent-gradient h-full transition-[width] duration-75" style={{ width: `${Math.min(100, level * 160)}%` }} />
              </div>
              <Button variant="secondary" size="sm" onClick={testMic}>
                <Mic className="size-3.5" /> {testing ? "Stop" : "Test mic"}
              </Button>
            </div>
          </Row>
          <p className="pt-2 text-xs text-muted">Speech recognition uses your browser's built-in engine when available (Chrome, Edge, Safari) and otherwise Whisper running locally in the browser.</p>
        </Card>

        <Card title="Tutor">
          <Row label="Watch my work" hint="After you stop drawing, Lumen takes a quick look and may chime in (or stay quiet).">
            <Segmented
              value={s.autoGlance}
              onChange={(v) => update({ autoGlance: v })}
              options={[
                { value: "off", label: "Off" },
                { value: "your_turn", label: "On my turn" },
                { value: "always", label: "Always" },
              ]}
            />
          </Row>
          <Row label={`Look after a pause of ${(s.glanceDelayMs / 1000).toFixed(1)} s`}>
            <Slider className="w-48" min={1500} max={6000} step={250} value={[s.glanceDelayMs]} onValueChange={([v]) => update({ glanceDelayMs: v })} aria-label="Glance delay" />
          </Row>
          <Row label="Thinking depth" hint="Higher is more careful but slower to respond.">
            <Segmented
              value={s.tutorEffort}
              onChange={(v) => update({ tutorEffort: v })}
              options={[
                { value: "low", label: "Fast" },
                { value: "medium", label: "Balanced" },
                { value: "high", label: "Deep" },
              ]}
            />
          </Row>
          <Row label="Model" hint="Leave blank for your Claude Code default.">
            <Input defaultValue={s.model} onBlur={(e) => update({ model: e.target.value.trim() })} placeholder="default" className="max-w-60 font-mono text-sm" aria-label="Model" />
          </Row>
          <Row label="Pomodoro timer" hint="25 minutes of focus, then a 5 minute break.">
            <Switch checked={s.pomodoro} onCheckedChange={(v) => update({ pomodoro: v })} aria-label="Pomodoro" />
          </Row>
        </Card>

        <Card title="Claude">
          <Row label="Connection" hint="Lumen uses your Claude Code sign-in. No API key needed.">
            <div className="flex items-center gap-2">
              {health == null ? (
                <Loader2 className="size-4 animate-spin text-muted" />
              ) : health.ok ? (
                <span className="flex items-center gap-1.5 text-sm text-success">
                  <CheckCircle2 className="size-4" /> Signed in
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-sm text-danger">
                  <AlertTriangle className="size-4" /> Not connected
                </span>
              )}
              <Button variant="ghost" size="sm" onClick={recheck} disabled={checking}>
                {checking ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCcw className="size-3.5" />} Check
              </Button>
            </div>
          </Row>
          {health && !health.ok && <p className="pt-2 text-xs text-muted">Run <code className="rounded bg-surface-2 px-1">claude</code> in a terminal and sign in, then click Check.</p>}
        </Card>

        <Card title="Your data">
          <Row label="Export everything" hint="Lessons, transcripts, boards, flashcards and quiz history as JSON.">
            <Button variant="secondary" size="sm" onClick={exportData}>
              <Download className="size-3.5" /> Export
            </Button>
          </Row>
          <Row label="Delete everything" hint="Removes all lessons, cards and uploads from this computer.">
            <Button variant="danger" size="sm" onClick={() => setWipe(true)}>
              <Trash2 className="size-3.5" /> Delete all
            </Button>
          </Row>
        </Card>
      </main>
      <Dialog open={wipe} onOpenChange={setWipe}>
        <DialogContent title="Delete all of your data?" description="Every lesson, board, flashcard, quiz and upload will be permanently removed. Export first if you want a copy.">
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setWipe(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={wipeAll}>
              Delete everything
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 rounded-2xl border border-hairline bg-surface p-5 shadow-hair">
      <h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">{title}</h2>
      <div className="divide-y divide-hairline">{children}</div>
    </section>
  );
}
function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        {hint && <div className="max-w-md text-xs text-muted">{hint}</div>}
      </div>
      {children}
    </div>
  );
}
