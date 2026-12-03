"use client";
// The live lesson controller: one WebSocket per session, playback of tutor turns, voice input with
// barge-in, auto-glance on the student's work, and all dock actions.
import { create } from "zustand";
import type { ClientMessage, ServerMessage, TutorBoardOp, TutorState } from "@/shared/protocol";
import type { AnyBoardObject, BBox } from "@/shared/board";
import { bboxUnion } from "@/shared/board";
import type { PlanStep } from "@/shared/subjects";
import { Playback } from "./playback";
import { tts } from "./tts";
import { SpeechInput, looksLikeEcho, type SttEngine } from "./stt";
import { useBoard } from "./board-store";
import { useSettings, prefersReducedMotion } from "./settings";
import { snapshotRegion, snapshotViewport, type ImagePayload } from "./snapshot";

export interface TranscriptEntry {
  id: number;
  role: "user" | "tutor";
  text: string;
  current?: string; // tutor: sentence being spoken now
  charIndex?: number;
  interrupted?: boolean;
  turn?: number;
}

interface LiveState {
  connected: boolean;
  ready: boolean;
  tutorState: TutorState;
  transcript: TranscriptEntry[];
  caption: { text: string; charIndex: number } | null;
  partial: string;
  listening: boolean;
  micStatus: string;
  sttEngine: SttEngine;
  plan: PlanStep[];
  currentStep: number;
  completedSteps: number[];
  justCompleted: number | null;
  glossary: Record<string, string>;
  error: string | null;
  echoWarning: boolean;
  pace: "slow" | "normal" | "fast";
  playing: boolean;
}

export const useLive = create<LiveState>(() => ({
  connected: false,
  ready: false,
  tutorState: "idle",
  transcript: [],
  caption: null,
  partial: "",
  listening: false,
  micStatus: "",
  sttEngine: "none",
  plan: [],
  currentStep: 0,
  completedSteps: [],
  justCompleted: null,
  glossary: {},
  error: null,
  echoWarning: false,
  pace: "normal",
  playing: false,
}));

let entryId = 1;
const paceFactor = () => ({ slow: 1.35, normal: 1, fast: 0.72 })[useLive.getState().pace];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class LiveController {
  private ws: WebSocket | null = null;
  private closed = false;
  private retry = 0;
  private playback: Playback;
  private stt: SpeechInput | null = null;
  private outboxTimer: ReturnType<typeof setInterval> | null = null;
  private startedLesson = false;
  private lastGlanceAt = 0;
  private glanceBaseline = new Set<string>();
  private echoCount = 0;
  private serverTurn = 0;
  private turnHadYourTurn = false;
  private pttActive = false;
  private turnsSinceThumb = 0;

  constructor(public lessonId: string) {
    this.playback = new Playback({
      speak: (text, onWord) => tts.speak(text, { onWord }),
      applyOps: (ops) => this.applyOps(ops),
      prefetch: (t) => tts.prefetch(t),
      onSentenceStart: (turn, text) => {
        useLive.setState({ tutorState: "speaking", caption: { text, charIndex: 0 } });
        this.updateTutorEntry(turn, (e) => ({ ...e, current: text, charIndex: 0 }));
      },
      onSentenceEnd: (turn, text) => {
        this.updateTutorEntry(turn, (e) => ({ ...e, text: (e.text ? e.text + " " : "") + text, current: undefined }));
      },
      onWord: (i) => {
        const c = useLive.getState().caption;
        if (c) useLive.setState({ caption: { ...c, charIndex: i } });
        const t = useLive.getState().transcript;
        const last = t[t.length - 1];
        if (last?.role === "tutor" && last.current) useLive.setState({ transcript: [...t.slice(0, -1), { ...last, charIndex: i }] });
      },
      onActive: (playing) => useLive.setState({ playing }),
      onTurnDone: () => {
        useLive.setState({ caption: null });
        const st = useLive.getState().tutorState;
        if (this.turnHadYourTurn || useBoard.getState().yourTurn) useLive.setState({ tutorState: "your_turn" });
        else if (st !== "thinking") useLive.setState({ tutorState: useLive.getState().listening ? "listening" : "idle" });
        if (++this.turnsSinceThumb >= 1) {
          this.turnsSinceThumb = 0;
          setTimeout(() => this.sendThumbnail(), 400);
        }
      },
    });
  }

  // ---------- connection ----------
  connect() {
    this.closed = false;
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      useLive.setState({ connected: true, error: null });
      this.send({ type: "hello", lessonId: this.lessonId });
      this.send({ type: "settings", autoGlance: useSettings.getState().settings.autoGlance });
    };
    ws.onmessage = (e) => this.onMessage(JSON.parse(e.data) as ServerMessage);
    ws.onclose = () => {
      useLive.setState({ connected: false });
      if (this.closed) return;
      const delay = Math.min(8000, 500 * 2 ** this.retry++);
      setTimeout(() => !this.closed && this.connect(), delay);
    };
    if (!this.outboxTimer)
      this.outboxTimer = setInterval(() => {
        const deltas = useBoard.getState().drainOutbox();
        if (deltas.length) this.send({ type: "board_delta", deltas });
      }, 120);
  }

  dispose() {
    this.closed = true;
    this.sendThumbnail();
    this.playback.stop();
    tts.stop();
    this.stt?.dispose();
    if (this.outboxTimer) clearInterval(this.outboxTimer);
    setTimeout(() => this.ws?.close(), 300);
  }

  send(m: ClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  private onMessage(m: ServerMessage) {
    switch (m.type) {
      case "ready": {
        const b = useBoard.getState();
        b.reset(m.objects as AnyBoardObject[], m.page, m.pages);
        useLive.setState({
          ready: true,
          plan: m.plan ?? [],
          currentStep: m.currentStep,
          completedSteps: m.completedSteps,
          glossary: m.glossary ?? {},
          transcript: m.messages.map((x) => ({ id: entryId++, role: x.role === "user" ? "user" : "tutor", text: x.text, interrupted: x.interrupted })),
        });
        this.glanceBaseline = new Set(Object.keys(useBoard.getState().objects));
        // Put the camera on the latest content.
        const latest = (m.objects as AnyBoardObject[]).filter((o) => o.page === m.page).sort((a, b) => b.bbox.y + b.bbox.h - (a.bbox.y + a.bbox.h))[0];
        if (latest && latest.bbox.y + latest.bbox.h > b.viewport.h - 80) b.setCamera({ x: -40, y: latest.bbox.y + latest.bbox.h - b.viewport.h + 160 });
        if (!m.messages.length && !this.startedLesson) {
          this.startedLesson = true;
          this.send({ type: "user_text", text: "", action: "start" });
        }
        break;
      }
      case "turn_start":
        this.serverTurn = m.turn;
        this.turnHadYourTurn = false;
        this.playback.startTurn(m.turn);
        break;
      case "tutor_state":
        if (m.state === "thinking") useLive.setState({ tutorState: "thinking" });
        else if (m.state === "drawing" && !useLive.getState().playing) useLive.setState({ tutorState: "thinking" });
        break;
      case "tutor_sentence":
        this.ensureTutorEntry(m.turn);
        this.playback.push({ kind: "sentence", turn: m.turn, seq: m.seq, text: m.text });
        break;
      case "tutor_board_op":
        this.playback.push({ kind: "ops", turn: m.turn, seq: m.seq, ops: m.ops, concurrent: m.concurrent });
        break;
      case "turn_end":
        this.playback.end(m.turn, m.seq);
        if (m.silent && !useLive.getState().playing) {
          const st = useLive.getState().tutorState;
          if (st === "thinking") useLive.setState({ tutorState: useBoard.getState().yourTurn ? "your_turn" : "idle" });
        }
        break;
      case "user_echo":
        break;
      case "glossary":
        useLive.setState({ glossary: { ...useLive.getState().glossary, [m.term.toLowerCase()]: m.definition } });
        break;
      case "lesson_step":
        useLive.setState({ currentStep: m.step, completedSteps: m.completed });
        break;
      case "error":
        if (m.code === "auth") window.dispatchEvent(new Event("lumen:auth-error"));
        useLive.setState({ error: m.message, tutorState: "idle" });
        break;
      case "request_snapshot":
      case "pong":
      case "tutor_token":
        break;
    }
  }

  // ---------- transcript ----------
  private ensureTutorEntry(turn: number) {
    const t = useLive.getState().transcript;
    if (t.some((e) => e.role === "tutor" && e.turn === turn)) return;
    useLive.setState({ transcript: [...t, { id: entryId++, role: "tutor", text: "", turn }] });
  }
  private updateTutorEntry(turn: number, fn: (e: TranscriptEntry) => TranscriptEntry) {
    const t = useLive.getState().transcript;
    const i = t.findLastIndex((e) => e.role === "tutor" && e.turn === turn);
    if (i < 0) return;
    const copy = [...t];
    copy[i] = fn(copy[i]);
    useLive.setState({ transcript: copy });
  }
  private addUser(text: string) {
    useLive.setState({ transcript: [...useLive.getState().transcript, { id: entryId++, role: "user", text }] });
  }

  // ---------- board ops ----------
  /** Follow the tutor: pan (never zoom in) so a new object is on screen, unless the student is busy elsewhere. */
  private ensureVisible(bb: BBox) {
    const b = useBoard.getState();
    const cam = b.camera;
    const vw = b.viewport.w / cam.zoom,
      vh = b.viewport.h / cam.zoom;
    const padL = 80 / cam.zoom, // toolbar
      padB = 120 / cam.zoom; // dock
    let { x, y } = cam;
    if (bb.x + bb.w > x + vw - 24) x = Math.min(bb.x - padL, bb.x + bb.w - vw + 40);
    if (bb.x < x + padL) x = bb.x - padL;
    if (bb.y + bb.h > y + vh - padB) y = Math.min(bb.y - 60, bb.y + bb.h - vh + padB + 20);
    if (bb.y < y + 20) y = bb.y - 60;
    if (x !== cam.x || y !== cam.y) b.setCamera({ x, y }, !prefersReducedMotion());
  }

  private async applyOps(ops: TutorBoardOp[]) {
    const b = useBoard.getState();
    const reduce = prefersReducedMotion();
    let wait = 0;
    for (const op of ops) {
      switch (op.op) {
        case "add": {
          const o = op.object as AnyBoardObject;
          if (o.page !== useBoard.getState().page) useBoard.getState().setPage(o.page);
          const dur = reduce ? 1 : Math.round((o.duration ?? 900) * paceFactor());
          const lead = reduce ? 0 : 280;
          const bb = o.bbox;
          // the tutor's cursor travels to where it is about to write, then along the stroke
          useBoard.setState({ tutorCursor: { x: bb.x, y: bb.y + Math.min(bb.h, 40) * 0.7, visible: true, moveMs: lead } });
          this.ensureVisible(bb);
          b.tutorAdd(o, { start: performance.now() + lead, duration: dur });
          setTimeout(() => useBoard.setState({ tutorCursor: { x: bb.x + bb.w, y: bb.y + Math.min(bb.h, 40) * 0.7 + (bb.h > 60 ? bb.h - 40 : 0), visible: true, moveMs: dur } }), lead);
          useLive.setState({ tutorState: "drawing" });
          wait = Math.max(wait, lead + dur * 0.85);
          break;
        }
        case "update":
          b.tutorUpdate(op.id, { bbox: op.bbox, data: op.data });
          wait = Math.max(wait, 200);
          break;
        case "erase":
          b.tutorErase(op.ids);
          wait = Math.max(wait, 150);
          break;
        case "new_page":
          useBoard.setState({ pages: Math.max(useBoard.getState().pages, op.page + 1) });
          useBoard.getState().setPage(op.page);
          wait = Math.max(wait, 300);
          break;
        case "focus":
          b.focusBox(op.bbox, !reduce);
          wait = Math.max(wait, reduce ? 0 : 450);
          break;
        case "point":
          useBoard.setState({ tutorCursor: { x: op.at[0], y: op.at[1], visible: true, moveMs: 450 } });
          wait = Math.max(wait, 650);
          break;
        case "your_turn":
          this.turnHadYourTurn = true;
          useBoard.setState({ yourTurn: { prompt: op.prompt ?? "Your turn", area: op.area } });
          this.glanceBaseline = new Set(Object.keys(useBoard.getState().objects));
          break;
        case "step": {
          const prev = useLive.getState().completedSteps;
          const newly = op.completed.find((c) => !prev.includes(c)) ?? null;
          useLive.setState({ currentStep: op.step, completedSteps: op.completed, justCompleted: newly });
          if (newly !== null) setTimeout(() => useLive.setState({ justCompleted: null }), 2200);
          break;
        }
      }
    }
    if (wait) await sleep(wait);
    setTimeout(() => {
      if (!useLive.getState().playing) useBoard.setState({ tutorCursor: { ...useBoard.getState().tutorCursor, visible: false } });
    }, 2500);
  }

  // ---------- interruption ----------
  /** Stop the tutor now (voice barge-in, Esc, or the stop button). */
  interrupt(reason: "voice" | "button" | "escape" | "text" = "button") {
    const busy = useLive.getState().playing || useLive.getState().tutorState === "thinking" || useLive.getState().tutorState === "speaking" || useLive.getState().tutorState === "drawing";
    if (!busy) return false;
    const info = this.playback.stop();
    tts.stop();
    this.send({ type: "interrupt", spoken: info.spoken, turn: info.turn || this.serverTurn, playedSeq: info.playedSeq, reason });
    // keep what was heard in the transcript, marked as interrupted
    this.updateTutorEntry(info.turn || this.serverTurn, (e) => ({ ...e, text: info.spoken || e.text, current: undefined, interrupted: true }));
    useLive.setState({ caption: null, tutorState: useLive.getState().listening ? "listening" : "idle", playing: false });
    return true;
  }

  // ---------- student input ----------
  async sendText(text: string, action?: Extract<ClientMessage, { type: "user_text" }>["action"], extra: { image?: ImagePayload; context?: any } = {}) {
    tts.unlock();
    if (useLive.getState().playing || useLive.getState().tutorState === "thinking") this.interrupt("text");
    if (text) this.addUser(text);
    else if (action && action !== "start") this.addUser(ACTION_LABEL[action] ?? action);
    useBoard.setState({ yourTurn: null });
    useLive.setState({ tutorState: "thinking", error: null });
    this.glanceBaseline = new Set(Object.keys(useBoard.getState().objects));
    this.send({ type: "user_text", text, action, image: extra.image as any, context: extra.context });
  }

  async checkWork() {
    const region = this.studentRegion(false);
    if (!region) {
      this.sendText("Can you check my work? (I haven't written anything yet.)", "check_work");
      return;
    }
    useLive.setState({ tutorState: "thinking" });
    const image = await snapshotRegion(region);
    this.sendText("", "check_work", { image, context: { region } });
  }

  setPace(p: "slow" | "normal" | "fast") {
    useLive.setState({ pace: p });
  }

  /** Bounding box of student work on the page (new since the last glance, or all). */
  private studentRegion(onlyNew: boolean): BBox | null {
    const b = useBoard.getState();
    const objs = Object.values(b.objects).filter((o) => o.page === b.page && o.author === "student" && (!onlyNew || !this.glanceBaseline.has(o.id)));
    if (!objs.length) return null;
    let box = objs.map((o) => o.bbox).reduce(bboxUnion);
    // include nearby tutor context (the problem being solved) above the work
    const tutorAbove = Object.values(b.objects).filter((o) => o.page === b.page && o.author === "tutor" && o.type !== "mark" && o.bbox.y + o.bbox.h <= box.y + 10 && o.bbox.y + o.bbox.h > box.y - 260);
    if (tutorAbove.length) box = bboxUnion(box, tutorAbove.map((o) => o.bbox).reduce(bboxUnion));
    return box;
  }

  /** Called by the whiteboard after the student pauses drawing. */
  async onStudentIdle() {
    const s = useSettings.getState().settings;
    const live = useLive.getState();
    if (s.autoGlance === "off" || live.playing || live.tutorState === "thinking") return;
    if (s.autoGlance === "your_turn" && !useBoard.getState().yourTurn) return;
    if (Date.now() - this.lastGlanceAt < 8000) return;
    const region = this.studentRegion(true);
    if (!region) return;
    this.lastGlanceAt = Date.now();
    const image = await snapshotRegion(region, 900);
    const n = Object.values(useBoard.getState().objects).filter((o) => o.author === "student" && !this.glanceBaseline.has(o.id)).length;
    this.send({ type: "board_snapshot", reason: "glance", image, region, summary: `${n} new student strokes/objects since the tutor last looked.` });
    this.glanceBaseline = new Set(Object.keys(useBoard.getState().objects));
  }

  async sendThumbnail() {
    try {
      const img = await snapshotViewport(480, "image/jpeg");
      if (img) this.send({ type: "board_snapshot", reason: "thumbnail", image: img, region: { x: 0, y: 0, w: 0, h: 0 } });
    } catch {}
  }

  // ---------- voice ----------
  async startListening() {
    tts.unlock();
    if (!this.stt) {
      this.stt = new SpeechInput({
        onSpeechStart: () => {
          // Whisper/VAD path: voice activity while the tutor talks = barge-in (echo-cancelled mic).
          if (this.stt?.engine === "whisper" && useLive.getState().playing) this.interrupt("voice");
        },
        onPartial: (text) => {
          useLive.setState({ partial: text });
          if (!useLive.getState().playing || this.stt?.engine !== "webspeech") return;
          const words = text.split(/\s+/).filter(Boolean).length;
          if (words < 2) return;
          if (looksLikeEcho(text, this.playback.recentText())) return this.noteEcho();
          this.interrupt("voice");
        },
        onFinal: (text) => this.onFinalSpeech(text),
        onError: (msg) => useLive.setState({ micStatus: msg, listening: false }),
        onStatus: (s) => useLive.setState({ micStatus: s === "listening" ? "" : s }),
      });
      useLive.setState({ sttEngine: this.stt.engine });
    }
    await this.stt.start();
    useLive.setState({ listening: true });
    if (!useLive.getState().playing && useLive.getState().tutorState === "idle") useLive.setState({ tutorState: "listening" });
  }

  stopListening() {
    this.stt?.stop();
    useLive.setState({ listening: false, partial: "" });
    if (useLive.getState().tutorState === "listening") useLive.setState({ tutorState: "idle" });
  }

  /** Push-to-talk: hold Space or the mic button. */
  async pttDown() {
    if (this.pttActive) return;
    this.pttActive = true;
    this.interrupt("voice");
    await this.startListening();
  }
  pttUp() {
    if (!this.pttActive) return;
    this.pttActive = false;
    this.stt?.finish();
    setTimeout(() => {
      if (!this.pttActive && useSettings.getState().settings.listenMode === "push") this.stopListening();
    }, 900);
  }

  private noteEcho() {
    this.echoCount++;
    if (this.echoCount >= 3 && !useLive.getState().echoWarning) useLive.setState({ echoWarning: true });
  }

  private async onFinalSpeech(text: string) {
    useLive.setState({ partial: "" });
    const clean = text.trim();
    if (!clean || clean === "…") return;
    if (useLive.getState().playing) {
      if (looksLikeEcho(clean, this.playback.recentText())) return this.noteEcho();
      this.interrupt("voice");
    }
    // Pointing context: laser in the last few seconds, or a selection.
    const b = useBoard.getState();
    let region: BBox | undefined;
    const laser = b.laser.filter((p) => Date.now() - p.t < 7000);
    if (laser.length) {
      const xs = laser.map((p) => p.x),
        ys = laser.map((p) => p.y);
      region = { x: Math.min(...xs) - 60, y: Math.min(...ys) - 60, w: Math.max(...xs) - Math.min(...xs) + 120, h: Math.max(...ys) - Math.min(...ys) + 120 };
      useBoard.setState({ laser: [] });
    } else if (b.selection.length) {
      region = b.selection.map((id) => b.objects[id]?.bbox).filter(Boolean).reduce(bboxUnion);
    }
    this.addUser(clean);
    useBoard.setState({ yourTurn: null });
    useLive.setState({ tutorState: "thinking" });
    let image: ImagePayload | undefined;
    if (region) image = await snapshotRegion(region, 900).catch(() => undefined);
    this.send({ type: "user_speech_final", text: clean, context: region ? { region, image: image as any, laser: laser.map((p) => [p.x, p.y] as [number, number]) } : undefined });
  }
}

export const ACTION_LABEL: Record<string, string> = {
  check_work: "Check my work",
  hint: "Give me a hint",
  next_step: "Show next step",
  slower: "Slower, please",
  faster: "Faster, please",
  explain_differently: "Explain it differently",
  practice_more: "Give me 3 more like this",
  why_step: "Why this step?",
  jump_step: "Let's go to this step",
};
