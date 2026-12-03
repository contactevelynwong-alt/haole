"use client";
// Plays a tutor turn in sequence order: sentences are spoken (TTS) and board ops are animated,
// exactly in the order Claude produced them. Ops marked concurrent start during the sentence before them.
import type { TutorBoardOp } from "@/shared/protocol";

export type PlayItem = { kind: "sentence"; turn: number; seq: number; text: string } | { kind: "ops"; turn: number; seq: number; ops: TutorBoardOp[]; concurrent?: boolean };

export interface PlaybackHooks {
  speak: (text: string, onWord: (i: number) => void) => Promise<void>;
  applyOps: (ops: TutorBoardOp[]) => Promise<void>;
  prefetch: (text: string) => void;
  onSentenceStart: (turn: number, text: string) => void;
  onSentenceEnd: (turn: number, text: string) => void;
  onWord: (charIndex: number) => void;
  onActive: (active: boolean) => void; // playing something
  onTurnDone: (turn: number) => void;
}

export class Playback {
  turn = 0;
  private items = new Map<number, PlayItem>();
  private next = 0;
  private endSeq: number | null = null;
  private running = false;
  private stopped = false;
  private cancelledTurn = 0;
  private spokenDone: string[] = [];
  private current: { text: string; charIndex: number } | null = null;
  private lastPlayedSeq = -1;
  private concurrentPromise: Promise<void> | null = null;

  constructor(private h: PlaybackHooks) {}

  startTurn(turn: number) {
    if (turn <= this.cancelledTurn) return;
    this.turn = turn;
    this.items.clear();
    this.next = 0;
    this.endSeq = null;
    this.stopped = false;
    this.spokenDone = [];
    this.current = null;
    this.lastPlayedSeq = -1;
  }

  push(item: PlayItem) {
    if (item.turn <= this.cancelledTurn) return;
    if (item.turn > this.turn) this.startTurn(item.turn);
    if (item.turn !== this.turn) return;
    if (item.kind === "sentence") this.h.prefetch(item.text);
    // A concurrent op that arrives while the sentence before it is still being spoken starts right away.
    if (item.kind === "ops" && item.concurrent && item.seq === this.next && this.current) {
      this.next++;
      this.lastPlayedSeq = Math.max(this.lastPlayedSeq, item.seq);
      this.concurrentPromise = this.h.applyOps(item.ops).catch(() => {});
      return;
    }
    this.items.set(item.seq, item);
    this.pump();
  }

  end(turn: number, seqCount: number) {
    if (turn !== this.turn || turn <= this.cancelledTurn) return;
    this.endSeq = seqCount;
    this.pump();
  }

  isActive() {
    return this.running || (this.endSeq === null && this.turn > this.cancelledTurn && this.turn > 0 && !this.stopped && this.items.size > 0);
  }

  private async pump() {
    if (this.running || this.stopped) return;
    this.running = true;
    this.h.onActive(true);
    const turn = this.turn;
    try {
      while (!this.stopped && turn === this.turn) {
        const item = this.items.get(this.next);
        if (!item) {
          if (this.endSeq !== null && this.next < this.endSeq) {
            this.next++; // a slot that never got filled (e.g. failed tool call): skip it
            continue;
          }
          break;
        }
        this.items.delete(this.next);
        this.next++;
        if (item.kind === "sentence") {
          this.current = { text: item.text, charIndex: 0 };
          this.h.onSentenceStart(turn, item.text);
          await this.h.speak(item.text, (i) => {
            if (this.current) this.current.charIndex = i;
            this.h.onWord(i);
          });
          if (this.stopped || turn !== this.turn) break;
          this.spokenDone.push(item.text);
          this.current = null;
          this.lastPlayedSeq = item.seq;
          this.h.onSentenceEnd(turn, item.text);
          if (this.concurrentPromise) {
            await this.concurrentPromise;
            this.concurrentPromise = null;
          }
        } else {
          this.lastPlayedSeq = item.seq;
          await this.h.applyOps(item.ops);
        }
      }
    } finally {
      this.running = false;
      const finished = !this.stopped && turn === this.turn && this.endSeq !== null && this.next >= this.endSeq && !this.items.size;
      this.h.onActive(false);
      if (finished) this.h.onTurnDone(turn);
    }
  }

  /** Barge-in: stop now and report exactly what the student heard. */
  stop(): { turn: number; playedSeq: number; spoken: string } {
    const partial = this.current ? cutAtWord(this.current.text, this.current.charIndex) : "";
    const spoken = [...this.spokenDone, partial].filter(Boolean).join(" ");
    const info = { turn: this.turn, playedSeq: this.lastPlayedSeq, spoken };
    this.stopped = true;
    this.cancelledTurn = Math.max(this.cancelledTurn, this.turn);
    this.items.clear();
    this.current = null;
    return info;
  }

  /** Text spoken so far in this turn (for echo detection). */
  recentText() {
    return [...this.spokenDone.slice(-2), this.current?.text ?? ""].join(" ");
  }
}

function cutAtWord(text: string, idx: number) {
  if (idx <= 0) return "";
  if (idx >= text.length) return text;
  const cut = text.lastIndexOf(" ", idx);
  return cut > 0 ? text.slice(0, cut) + "…" : "";
}
