// A compact FSRS-4.5 style scheduler. Cards carry stability (days), difficulty (1..10),
// reps, lapses, state and due date. Grades: 1 Again, 2 Hard, 3 Good, 4 Easy.

export type Grade = 1 | 2 | 3 | 4;
export type CardState = "new" | "learning" | "review" | "relearning";

export interface FsrsCard {
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  state: CardState;
  due: number; // epoch ms
  lastReview: number | null;
}

// Default FSRS-4.5 weights.
const W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
const DECAY = -0.5;
const FACTOR = 19 / 81;
const REQUEST_RETENTION = 0.9;
const DAY = 86_400_000;

export function newCard(now = Date.now()): FsrsCard {
  return { stability: 0, difficulty: 0, reps: 0, lapses: 0, state: "new", due: now, lastReview: null };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function retrievability(elapsedDays: number, stability: number) {
  return Math.pow(1 + (FACTOR * elapsedDays) / stability, DECAY);
}

function nextInterval(stability: number) {
  const i = (stability / FACTOR) * (Math.pow(REQUEST_RETENTION, 1 / DECAY) - 1);
  return clamp(Math.round(i), 1, 36500);
}

const initStability = (g: Grade) => Math.max(W[g - 1], 0.1);
const initDifficulty = (g: Grade) => clamp(W[4] - (g - 3) * W[5], 1, 10);

function nextDifficulty(d: number, g: Grade) {
  const nd = d - W[6] * (g - 3);
  return clamp(W[7] * initDifficulty(4) + (1 - W[7]) * nd, 1, 10);
}

function recallStability(d: number, s: number, r: number, g: Grade) {
  const hard = g === 2 ? W[15] : 1;
  const easy = g === 4 ? W[16] : 1;
  return s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp((1 - r) * W[10]) - 1) * hard * easy);
}

function forgetStability(d: number, s: number, r: number) {
  return W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14]);
}

export function review(card: FsrsCard, grade: Grade, now = Date.now()): FsrsCard {
  const c = { ...card };
  if (c.state === "new") {
    c.difficulty = initDifficulty(grade);
    c.stability = initStability(grade);
    c.reps = 1;
    if (grade === 1) {
      c.state = "learning";
      c.due = now + 60_000;
    } else if (grade === 2) {
      c.state = "learning";
      c.due = now + 5 * 60_000;
    } else if (grade === 3) {
      c.state = "learning";
      c.due = now + 10 * 60_000;
    } else {
      c.state = "review";
      c.due = now + nextInterval(c.stability) * DAY;
    }
    c.lastReview = now;
    return c;
  }
  const elapsed = c.lastReview ? Math.max(0, (now - c.lastReview) / DAY) : 0;
  const r = retrievability(elapsed, c.stability || 0.1);
  c.difficulty = nextDifficulty(c.difficulty, grade);
  c.reps += 1;
  if (grade === 1) {
    c.lapses += 1;
    c.stability = Math.max(0.1, forgetStability(c.difficulty, c.stability, r));
    c.state = "relearning";
    c.due = now + 5 * 60_000;
  } else if (c.state === "learning" || c.state === "relearning") {
    c.stability = Math.max(c.stability, recallStability(c.difficulty, c.stability, r, grade));
    if (grade === 2) c.due = now + 10 * 60_000;
    else {
      c.state = "review";
      c.due = now + nextInterval(c.stability) * DAY;
    }
  } else {
    c.stability = recallStability(c.difficulty, c.stability, r, grade);
    c.due = now + nextInterval(c.stability) * DAY;
  }
  c.lastReview = now;
  return c;
}

/** Human-friendly preview of the next interval for each grade (shown on the buttons). */
export function previewIntervals(card: FsrsCard, now = Date.now()): Record<Grade, string> {
  const out = {} as Record<Grade, string>;
  for (const g of [1, 2, 3, 4] as Grade[]) out[g] = formatInterval(review(card, g, now).due - now);
  return out;
}

export function formatInterval(ms: number) {
  const m = ms / 60_000;
  if (m < 60) return `${Math.max(1, Math.round(m))}m`;
  const h = m / 60;
  if (h < 24) return `${Math.round(h)}h`;
  const d = h / 24;
  if (d < 30) return `${Math.round(d)}d`;
  if (d < 365) return `${Math.round(d / 30)}mo`;
  return `${(d / 365).toFixed(1)}y`;
}
