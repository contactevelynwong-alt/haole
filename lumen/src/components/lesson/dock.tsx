"use client";
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Mic, MicOff, Square, CheckCheck, Lightbulb, StepForward, Gauge, RefreshCcw, Captions, MoreHorizontal, Repeat } from "lucide-react";
import { useLive, type LiveController } from "@/lib/client/live";
import { mic } from "@/lib/client/stt";
import { tts } from "@/lib/client/tts";
import { useSettings } from "@/lib/client/settings";
import { Orb } from "@/components/orb";
import { Popover, PopoverContent, PopoverTrigger, Tip, Segmented } from "@/components/ui/misc";
import { cn } from "@/lib/utils";

const STATUS: Record<string, string> = {
  idle: "Ready",
  listening: "Listening…",
  thinking: "Thinking…",
  speaking: "Speaking…",
  drawing: "Drawing…",
  your_turn: "Your turn",
};

function Waveform({ active }: { active: boolean }) {
  const [bars, setBars] = useState<number[]>(Array(18).fill(0));
  useEffect(() => {
    if (!active) return setBars(Array(18).fill(0));
    let raf = 0;
    const loop = () => {
      setBars(mic.bars(18));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return (
    <div className="flex h-7 items-center gap-[2.5px]" aria-hidden>
      {bars.map((b, i) => (
        <span key={i} className="w-[3px] rounded-full bg-white transition-[height] duration-75" style={{ height: `${Math.max(3, b * 28)}px`, opacity: 0.35 + b * 0.65 }} />
      ))}
    </div>
  );
}

function useOrbLevel(on: boolean) {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!on) return setLevel(0);
    let raf = 0;
    const loop = () => {
      setLevel(tts.level());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [on]);
  return level;
}

export function Dock({ ctl }: { ctl: LiveController }) {
  const state = useLive((s) => s.tutorState);
  const listening = useLive((s) => s.listening);
  const playing = useLive((s) => s.playing);
  const partial = useLive((s) => s.partial);
  const micStatus = useLive((s) => s.micStatus);
  const pace = useLive((s) => s.pace);
  const listenMode = useSettings((s) => s.settings.listenMode);
  const captions = useSettings((s) => s.settings.captions);
  const update = useSettings((s) => s.update);
  const level = useOrbLevel(state === "speaking" || playing);
  const busy = playing || state === "thinking" || state === "speaking" || state === "drawing";
  const holding = useRef(false);

  const micDown = () => {
    if (listenMode === "push") {
      holding.current = true;
      ctl.pttDown();
    } else if (listening) ctl.stopListening();
    else {
      ctl.interrupt("voice");
      ctl.startListening();
    }
  };
  const micUp = () => {
    if (listenMode === "push" && holding.current) {
      holding.current = false;
      ctl.pttUp();
    }
  };

  return (
    <div data-ui className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex flex-col items-center gap-2 px-3">
      <AnimatePresence>
        {(partial || micStatus) && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="glass pointer-events-auto max-w-xl rounded-2xl px-4 py-2 text-sm text-ink shadow-soft">
            {micStatus || <span className="text-muted">“{partial}”</span>}
          </motion.div>
        )}
      </AnimatePresence>
      <div className="glass pointer-events-auto flex items-center gap-1.5 rounded-[22px] p-1.5 pl-2 shadow-lift">
        <div className="flex items-center gap-2.5 pr-2">
          <Orb state={state} level={level} size={30} />
          <div className="hidden w-[92px] sm:block">
            <div className={cn("text-[13px] font-semibold", state === "your_turn" ? "text-accent" : "text-ink")} aria-live="polite">
              {STATUS[state] ?? "Ready"}
            </div>
            <div className="text-[11px] text-muted">{listening ? (listenMode === "push" ? "Hold Space to talk" : "Mic on") : "Mic off"}</div>
          </div>
        </div>
        <Tip label={listenMode === "push" ? "Hold to talk" : listening ? "Mute mic" : "Turn on mic"} shortcut={listenMode === "push" ? "Hold ␣" : undefined}>
          <button
            onPointerDown={micDown}
            onPointerUp={micUp}
            onPointerLeave={micUp}
            aria-label={listening ? "Microphone on" : "Microphone off"}
            aria-pressed={listening}
            data-testid="mic-button"
            className={cn("relative grid h-12 place-items-center rounded-2xl px-4 text-white transition-all", listening ? "accent-gradient breathe min-w-[96px]" : "min-w-12 bg-ink text-paper hover:opacity-90")}
          >
            {listening ? <div className="flex items-center gap-2"><Mic className="size-5" /><Waveform active={listening} /></div> : <MicOff className="size-5" />}
          </button>
        </Tip>
        <Tip label="Stop / interrupt" shortcut="Esc">
          <button onClick={() => ctl.interrupt("button")} disabled={!busy} aria-label="Stop the tutor" className="grid size-12 place-items-center rounded-2xl text-ink transition hover:bg-surface-2 disabled:opacity-30">
            <Square className="size-[18px] fill-current" />
          </button>
        </Tip>
        <div className="mx-1 h-7 w-px bg-hairline" />
        <DockAction icon={CheckCheck} label="Check my work" onClick={() => ctl.checkWork()} testId="check-work" primary />
        <DockAction icon={Lightbulb} label="Give me a hint" onClick={() => ctl.sendText("", "hint")} />
        <DockAction icon={StepForward} label="Show next step" onClick={() => ctl.sendText("", "next_step")} className="hidden md:flex" />
        <DockAction icon={RefreshCcw} label="Explain differently" onClick={() => ctl.sendText("", "explain_differently")} className="hidden lg:flex" />
        <Popover>
          <PopoverTrigger asChild>
            <button aria-label="More actions" className="grid size-10 place-items-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-ink">
              <MoreHorizontal className="size-5" />
            </button>
          </PopoverTrigger>
          <PopoverContent side="top" className="w-64 p-2">
            <div className="px-2 pb-1 pt-1 text-xs font-medium text-muted">Pace</div>
            <div className="px-1 pb-2">
              <Segmented
                size="sm"
                value={pace}
                onChange={(p) => {
                  ctl.setPace(p);
                  if (p !== "normal") ctl.sendText("", p === "slow" ? "slower" : "faster");
                }}
                options={[
                  { value: "slow", label: "Slower" },
                  { value: "normal", label: "Normal" },
                  { value: "fast", label: "Faster" },
                ]}
              />
            </div>
            <MenuBtn icon={StepForward} onClick={() => ctl.sendText("", "next_step")}>
              Show next step
            </MenuBtn>
            <MenuBtn icon={RefreshCcw} onClick={() => ctl.sendText("", "explain_differently")}>
              Explain differently
            </MenuBtn>
            <MenuBtn icon={Repeat} onClick={() => ctl.sendText("", "practice_more")}>
              Give me 3 more like this
            </MenuBtn>
            <MenuBtn icon={Gauge} onClick={() => update({ listenMode: listenMode === "push" ? "always" : "push" })}>
              {listenMode === "push" ? "Switch to always listening" : "Switch to push-to-talk"}
            </MenuBtn>
          </PopoverContent>
        </Popover>
        <Tip label={captions ? "Hide captions" : "Show captions"}>
          <button onClick={() => update({ captions: !captions })} aria-pressed={captions} aria-label="Captions" className={cn("grid size-10 place-items-center rounded-xl transition hover:bg-surface-2", captions ? "text-accent" : "text-muted")}>
            <Captions className="size-5" />
          </button>
        </Tip>
      </div>
    </div>
  );
}

function DockAction({ icon: Icon, label, onClick, primary, className, testId }: { icon: any; label: string; onClick: () => void; primary?: boolean; className?: string; testId?: string }) {
  return (
    <Tip label={label}>
      <button onClick={onClick} aria-label={label} data-testid={testId} className={cn("flex h-10 items-center gap-2 whitespace-nowrap rounded-xl px-3 text-[13px] font-medium transition", primary ? "bg-accent-soft text-accent hover:brightness-95" : "text-ink hover:bg-surface-2", className)}>
        <Icon className="size-[18px]" />
        <span className="hidden xl:inline">{label}</span>
      </button>
    </Tip>
  );
}

function MenuBtn({ icon: Icon, children, onClick }: { icon: any; children: React.ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-surface-2">
      <Icon className="size-4 text-muted" />
      {children}
    </button>
  );
}

/** Captions for the tutor's speech with the current word highlighted. */
export function CaptionBar() {
  const caption = useLive((s) => s.caption);
  const on = useSettings((s) => s.settings.captions);
  if (!on || !caption) return null;
  const { text, charIndex } = caption;
  const end = text.indexOf(" ", charIndex);
  const wordStart = text.lastIndexOf(" ", Math.max(0, charIndex - 1)) + 1;
  const wordEnd = end === -1 ? text.length : end;
  return (
    <div data-ui className="pointer-events-none absolute inset-x-0 bottom-[96px] z-20 flex justify-center px-6" aria-live="off">
      <div className="max-w-2xl rounded-2xl bg-[rgba(20,20,26,0.78)] px-4 py-2 text-center text-[17px] leading-snug text-white/70 shadow-lift backdrop-blur-md" data-testid="caption">
        <span className="text-white">{text.slice(0, wordStart)}</span>
        <span className="rounded bg-white/20 px-0.5 text-white">{text.slice(wordStart, wordEnd)}</span>
        <span>{text.slice(wordEnd)}</span>
      </div>
    </div>
  );
}
