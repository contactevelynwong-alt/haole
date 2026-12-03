"use client";
// Speech-to-text. Primary: Web Speech API (continuous, interim results). Fallback: Silero VAD + Whisper in a worker.
// Also owns the mic stream (echo cancellation + noise suppression) used for the live waveform.
import { useSettings } from "./settings";

export interface SttHandlers {
  onSpeechStart: () => void; // voice activity started (used for barge-in)
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  onError?: (msg: string) => void;
  onStatus?: (s: string) => void;
}

export type SttEngine = "webspeech" | "whisper" | "none";

export function detectEngine(): SttEngine {
  if (typeof window === "undefined") return "none";
  const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (SR) return "webspeech";
  if (navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== "undefined") return "whisper";
  return "none";
}

// ---------- mic level (waveform) ----------
class Mic {
  stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private buf: Uint8Array<ArrayBuffer> | null = null;

  async open() {
    if (this.stream) return this.stream;
    const deviceId = useSettings.getState().settings.micDeviceId;
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    this.ctx = new AudioContext();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.6;
    src.connect(this.analyser);
    this.buf = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    return this.stream;
  }

  close() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.analyser = null;
  }

  /** frequency bars 0..1 */
  bars(n = 24): number[] {
    if (!this.analyser || !this.buf) return Array(n).fill(0);
    this.analyser.getByteFrequencyData(this.buf);
    const out: number[] = [];
    const usable = Math.floor(this.buf.length * 0.45);
    const step = Math.max(1, Math.floor(usable / n));
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = 0; j < step; j++) s += this.buf[i * step + j] ?? 0;
      out.push(Math.min(1, s / step / 180));
    }
    return out;
  }

  level() {
    const b = this.bars(12);
    return b.reduce((a, c) => a + c, 0) / b.length;
  }
}
export const mic = typeof window !== "undefined" ? ((window as any).__lumenMic ??= new Mic()) : (null as unknown as Mic);

// ---------- Web Speech ----------
class WebSpeechSTT {
  private rec: any = null;
  private active = false;
  private speaking = false;
  constructor(private h: SttHandlers) {}

  start() {
    if (this.active) return;
    this.active = true;
    this.spawn();
  }

  private spawn() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = navigator.language?.startsWith("en") ? navigator.language : "en-US";
    rec.maxAlternatives = 1;
    rec.onresult = (e: any) => {
      let interim = "";
      let final = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) final += r[0].transcript;
        else interim += r[0].transcript;
      }
      if ((interim || final) && !this.speaking) {
        this.speaking = true;
        this.h.onSpeechStart();
      }
      if (interim) this.h.onPartial(interim.trim());
      if (final.trim()) {
        this.speaking = false;
        this.h.onFinal(final.trim());
      }
    };
    rec.onerror = (e: any) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        this.active = false;
        this.h.onError?.("Microphone access was blocked. Allow the mic in your browser's site settings.");
      } else this.h.onError?.(`Speech recognition: ${e.error}`);
    };
    rec.onend = () => {
      this.speaking = false;
      if (this.active) setTimeout(() => this.active && this.spawn(), 120);
    };
    try {
      rec.start();
      this.rec = rec;
      this.h.onStatus?.("listening");
    } catch {}
  }

  stop() {
    this.active = false;
    try {
      this.rec?.stop();
    } catch {}
    this.rec = null;
  }

  /** In push-to-talk, end the utterance now and deliver whatever was heard. */
  finish() {
    try {
      this.rec?.stop();
    } catch {}
  }
}

// ---------- Whisper + Silero VAD ----------
function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("failed to load " + src));
    document.head.appendChild(s);
  });
}

class WhisperSTT {
  private vad: any = null;
  private worker: Worker | null = null;
  private id = 0;
  private active = false;
  constructor(private h: SttHandlers) {}

  async start() {
    if (this.active) return;
    this.active = true;
    if (!this.worker) {
      this.worker = new Worker("/workers/whisper.js", { type: "module" });
      this.worker.onmessage = (e) => {
        const m = e.data;
        if (m.type === "text" && m.text && !/^\[.*\]$|^\(.*\)$/.test(m.text)) this.h.onFinal(m.text);
        else if (m.type === "progress") this.h.onStatus?.(`Loading speech model… ${Math.round((m.loaded / m.total) * 100)}%`);
        else if (m.type === "ready") this.h.onStatus?.("listening");
        else if (m.type === "error") this.h.onError?.("Whisper: " + m.message);
      };
      this.worker.postMessage({ type: "load" });
    }
    if (!this.vad) {
      await loadScript("/vendor/ort.wasm.min.js");
      await loadScript("/vendor/vad.bundle.min.js");
      const vad = (window as any).vad;
      this.vad = await vad.MicVAD.new({
        baseAssetPath: "/vendor/",
        onnxWASMBasePath: "/vendor/",
        model: "v5",
        positiveSpeechThreshold: 0.6,
        negativeSpeechThreshold: 0.4,
        redemptionMs: 700,
        getStream: () => mic.open(),
        onSpeechStart: () => this.h.onSpeechStart(),
        onSpeechEnd: (audio: Float32Array) => {
          this.h.onPartial("…");
          this.worker?.postMessage({ type: "transcribe", id: ++this.id, audio }, [audio.buffer]);
        },
      });
    }
    this.vad.start();
  }

  stop() {
    this.active = false;
    this.vad?.pause();
  }

  finish() {
    this.vad?.pause();
    if (this.active) setTimeout(() => this.active && this.vad?.start(), 50);
  }
}

export class SpeechInput {
  engine: SttEngine;
  private impl: WebSpeechSTT | WhisperSTT | null = null;
  constructor(private h: SttHandlers) {
    this.engine = detectEngine();
  }
  async start() {
    if (this.engine === "none") {
      this.h.onError?.("Voice input isn't supported in this browser. Chrome or Edge work best.");
      return;
    }
    try {
      await mic.open();
    } catch {
      this.h.onError?.("Microphone access was blocked. Allow the mic in your browser's site settings.");
      return;
    }
    if (!this.impl) this.impl = this.engine === "webspeech" ? new WebSpeechSTT(this.h) : new WhisperSTT(this.h);
    await this.impl.start();
  }
  stop() {
    this.impl?.stop();
  }
  finish() {
    this.impl?.finish();
  }
  dispose() {
    this.impl?.stop();
    mic.close();
  }
}

/** Heuristic echo detector: is the heard text mostly the tutor's own words? */
export function looksLikeEcho(heard: string, tutorText: string) {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 1);
  const h = norm(heard);
  if (!h.length) return true;
  const t = new Set(norm(tutorText));
  const overlap = h.filter((w) => t.has(w)).length / h.length;
  return h.length >= 2 && overlap >= 0.6;
}
