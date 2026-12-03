"use client";
// Text-to-speech: Kokoro (local neural voice in a worker) with a speechSynthesis fallback.
// Exposes word timing (for caption highlight) and an output level (for the tutor orb).
import { useSettings } from "./settings";

export interface SpeakHandlers {
  onStart?: () => void;
  onWord?: (charIndex: number) => void;
}

type KokoroStatus = "idle" | "loading" | "ready" | "error";

class TTS {
  private worker: Worker | null = null;
  kokoroStatus: KokoroStatus = "idle";
  kokoroProgress = 0;
  private reqId = 0;
  private pendingAudio = new Map<number, { resolve: (b: AudioBuffer) => void; reject: (e: Error) => void }>();
  private cache = new Map<string, Promise<AudioBuffer>>();
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private gain: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private stopCurrent: (() => void) | null = null;
  private simulatedLevel = 0;
  private listeners = new Set<() => void>();
  speaking = false;

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    for (const l of this.listeners) l();
  }

  private audio() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.gain = this.ctx.createGain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.gain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  /** Call from a user gesture so audio can start later without autoplay blocks. */
  unlock() {
    try {
      this.audio();
      if ("speechSynthesis" in window) speechSynthesis.getVoices();
    } catch {}
  }

  loadKokoro() {
    if (this.kokoroStatus !== "idle" || typeof Worker === "undefined") return;
    this.kokoroStatus = "loading";
    this.emit();
    try {
      this.worker = new Worker("/workers/kokoro.js", { type: "module" });
    } catch {
      this.kokoroStatus = "error";
      this.emit();
      return;
    }
    const files = new Map<string, { loaded: number; total: number }>();
    this.worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === "progress") {
        files.set(m.file, { loaded: m.loaded, total: m.total });
        let l = 0,
          t = 0;
        for (const f of files.values()) (l += f.loaded), (t += f.total);
        this.kokoroProgress = t ? l / t : 0;
        this.emit();
      } else if (m.type === "ready") {
        this.kokoroStatus = "ready";
        this.emit();
      } else if (m.type === "audio") {
        const p = this.pendingAudio.get(m.id);
        if (!p) return;
        this.pendingAudio.delete(m.id);
        const ctx = this.audio();
        const buf = ctx.createBuffer(1, m.samples.length, m.sampleRate);
        buf.copyToChannel(m.samples, 0);
        p.resolve(buf);
      } else if (m.type === "error") {
        if (m.id && this.pendingAudio.has(m.id)) {
          this.pendingAudio.get(m.id)!.reject(new Error(m.message));
          this.pendingAudio.delete(m.id);
        } else {
          console.warn("[lumen] Kokoro failed to load:", m.message);
          this.kokoroStatus = "error";
          this.emit();
        }
      }
    };
    this.worker.onerror = () => {
      this.kokoroStatus = "error";
      this.emit();
    };
    this.worker.postMessage({ type: "load", webgpu: false });
  }

  private useKokoro() {
    const s = useSettings.getState().settings;
    return s.ttsEngine === "kokoro" && this.kokoroStatus === "ready";
  }

  private synth(text: string): Promise<AudioBuffer> {
    const s = useSettings.getState().settings;
    const key = `${s.kokoroVoice}|${s.voiceRate}|${text}`;
    let p = this.cache.get(key);
    if (!p) {
      const id = ++this.reqId;
      p = new Promise<AudioBuffer>((resolve, reject) => {
        this.pendingAudio.set(id, { resolve, reject });
        this.worker!.postMessage({ type: "generate", id, text, voice: s.kokoroVoice, speed: s.voiceRate });
      });
      this.cache.set(key, p);
      if (this.cache.size > 40) this.cache.delete(this.cache.keys().next().value!);
    }
    return p;
  }

  /** Start synthesizing ahead of time so playback is gapless. */
  /** Per-lesson mute (the lesson's Voice option); captions still pace the words. */
  muted = false;

  prefetch(text: string) {
    if (this.useKokoro()) this.synth(text).catch(() => {});
  }

  /** Speak one sentence; resolves when finished or stopped. */
  async speak(text: string, h: SpeakHandlers = {}): Promise<void> {
    const s = useSettings.getState().settings;
    if (!s.voiceEnabled || this.muted) return this.silent(text, h, 0.75);
    if (this.useKokoro()) {
      try {
        return await this.speakKokoro(text, h);
      } catch (e) {
        console.warn("[lumen] Kokoro speak failed, using system voice", e);
      }
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window && speechSynthesis.getVoices().length) return this.speakSystem(text, h);
    return this.silent(text, h, 1);
  }

  private async speakKokoro(text: string, h: SpeakHandlers) {
    const buf = await this.synth(text);
    const ctx = this.audio();
    return new Promise<void>((resolve) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      this.gain!.gain.cancelScheduledValues(ctx.currentTime);
      this.gain!.gain.setValueAtTime(1, ctx.currentTime);
      src.connect(this.gain!);
      this.source = src;
      this.speaking = true;
      const dur = buf.duration * 1000;
      const start = performance.now();
      let raf = 0;
      const tick = () => {
        const frac = Math.min(1, (performance.now() - start) / dur);
        h.onWord?.(Math.floor(frac * text.length));
        if (frac < 1) raf = requestAnimationFrame(tick);
      };
      const done = () => {
        cancelAnimationFrame(raf);
        this.speaking = false;
        this.source = null;
        this.stopCurrent = null;
        h.onWord?.(text.length);
        resolve();
      };
      src.onended = done;
      this.stopCurrent = () => {
        try {
          const t = ctx.currentTime;
          this.gain!.gain.setValueAtTime(this.gain!.gain.value, t);
          this.gain!.gain.linearRampToValueAtTime(0, t + 0.15);
          src.stop(t + 0.16);
        } catch {
          done();
        }
      };
      h.onStart?.();
      src.start();
      raf = requestAnimationFrame(tick);
    });
  }

  private pickSystemVoice(): SpeechSynthesisVoice | null {
    const s = useSettings.getState().settings;
    const voices = speechSynthesis.getVoices();
    if (s.systemVoice) {
      const v = voices.find((v) => v.name === s.systemVoice);
      if (v) return v;
    }
    return bestSystemVoice(voices);
  }

  private speakSystem(text: string, h: SpeakHandlers) {
    const s = useSettings.getState().settings;
    return new Promise<void>((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      const v = this.pickSystemVoice();
      if (v) u.voice = v;
      u.rate = s.voiceRate;
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        clearInterval(levelTimer);
        clearTimeout(watchdog);
        this.speaking = false;
        this.simulatedLevel = 0;
        this.stopCurrent = null;
        h.onWord?.(text.length);
        resolve();
      };
      const levelTimer = setInterval(() => (this.simulatedLevel = 0.15 + Math.random() * 0.25), 90);
      // Chrome sometimes never fires onend for long utterances; guard with an estimate.
      const watchdog = setTimeout(done, estimateMs(text, s.voiceRate) * 1.8 + 2500);
      u.onstart = () => {
        this.speaking = true;
        h.onStart?.();
      };
      u.onboundary = (e) => h.onWord?.(e.charIndex);
      u.onend = done;
      u.onerror = done;
      this.stopCurrent = () => {
        speechSynthesis.cancel();
        done();
      };
      speechSynthesis.speak(u);
    });
  }

  /** No audio: just pace captions by an estimate. */
  private silent(text: string, h: SpeakHandlers, factor: number) {
    const s = useSettings.getState().settings;
    return new Promise<void>((resolve) => {
      const dur = estimateMs(text, s.voiceRate) * factor;
      const start = performance.now();
      let raf = 0;
      h.onStart?.();
      this.speaking = true;
      const tick = () => {
        const frac = Math.min(1, (performance.now() - start) / dur);
        h.onWord?.(Math.floor(frac * text.length));
        if (frac >= 1) return finish();
        raf = requestAnimationFrame(tick);
      };
      const finish = () => {
        cancelAnimationFrame(raf);
        this.speaking = false;
        this.stopCurrent = null;
        resolve();
      };
      this.stopCurrent = finish;
      raf = requestAnimationFrame(tick);
    });
  }

  /** Fade out and stop immediately (barge-in). */
  stop() {
    this.stopCurrent?.();
    if (typeof window !== "undefined" && "speechSynthesis" in window) speechSynthesis.cancel();
  }

  /** 0..1 output loudness for the orb. */
  level(): number {
    if (this.analyser && this.source) {
      const data = new Uint8Array(this.analyser.fftSize);
      this.analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += ((v - 128) / 128) ** 2;
      return Math.min(1, Math.sqrt(sum / data.length) * 3);
    }
    return this.speaking ? this.simulatedLevel : 0;
  }
}

export function estimateMs(text: string, rate = 1) {
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(700, (words * 380) / rate);
}

export function bestSystemVoice(voices: SpeechSynthesisVoice[]) {
  const en = voices.filter((v) => /^en[-_]/i.test(v.lang) || v.lang === "en");
  const pool = en.length ? en : voices;
  const score = (v: SpeechSynthesisVoice) => (/natural|neural/i.test(v.name) ? 6 : 0) + (/premium|enhanced/i.test(v.name) ? 5 : 0) + (/google/i.test(v.name) ? 3 : 0) + (/samantha|ava|allison|aria|jenny|emma/i.test(v.name) ? 2 : 0) + (/en[-_]US/i.test(v.lang) ? 1 : 0) - (v.localService ? 0 : 0.5);
  return [...pool].sort((a, b) => score(b) - score(a))[0] ?? null;
}

export const KOKORO_VOICES = [
  { id: "af_heart", label: "Heart (warm, US)" },
  { id: "af_bella", label: "Bella (bright, US)" },
  { id: "af_nicole", label: "Nicole (soft, US)" },
  { id: "am_michael", label: "Michael (calm, US)" },
  { id: "am_fenrir", label: "Fenrir (deep, US)" },
  { id: "bf_emma", label: "Emma (UK)" },
  { id: "bm_george", label: "George (UK)" },
];

export const tts = typeof window !== "undefined" ? ((window as any).__lumenTts ??= new TTS()) : (null as unknown as TTS);
