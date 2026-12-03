// Real-time voice: browser speech recognition (live transcript) + speech synthesis.
// Uses the Web Speech API, so it works in Chrome, Edge and Safari with no extra API keys.

export const LANG_CODES = {
  English: "en-US", Spanish: "es-ES", French: "fr-FR", German: "de-DE", Portuguese: "pt-BR",
  "Chinese (Simplified)": "zh-CN", Hindi: "hi-IN", Arabic: "ar-SA", Vietnamese: "vi-VN",
  Korean: "ko-KR", Japanese: "ja-JP", Tagalog: "fil-PH", Italian: "it-IT", Russian: "ru-RU",
};

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = !!Recognition;
export const canSpeak = "speechSynthesis" in window;

/**
 * Continuous speech-to-text. Calls onTranscript(finalText, interimText) as you talk,
 * and onSilence(finalText) after `silenceMs` without new speech (used for hands-free sending).
 */
export class Listener {
  constructor({ onTranscript, onSilence, onState, silenceMs = 1400 }) {
    this.onTranscript = onTranscript;
    this.onSilence = onSilence;
    this.onState = onState || (() => {});
    this.silenceMs = silenceMs;
    this.active = false;
    this.finalText = "";
    this.rec = null;
    this.timer = null;
  }

  start(lang) {
    if (!canListen || this.active) return;
    this.active = true;
    this.finalText = "";
    this._open(lang);
    this.onState("listening");
  }

  _open(lang) {
    const rec = new Recognition();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) this.finalText += (this.finalText ? " " : "") + r[0].transcript.trim();
        else interim += r[0].transcript;
      }
      this.onTranscript(this.finalText, interim.trim());
      this._armSilence();
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        this.active = false;
        this.onState("denied");
      }
    };
    // Browsers end recognition after a while; keep it going while we're active.
    rec.onend = () => { if (this.active) { try { rec.start(); } catch { /* already started */ } } };
    this.rec = rec;
    this.lang = lang;
    try { rec.start(); } catch { /* already started */ }
  }

  _armSilence() {
    clearTimeout(this.timer);
    if (!this.onSilence) return;
    this.timer = setTimeout(() => {
      if (this.active && this.finalText.trim()) this.onSilence(this.finalText.trim());
    }, this.silenceMs);
  }

  stop() {
    clearTimeout(this.timer);
    if (!this.active) return this.finalText;
    this.active = false;
    try { this.rec.stop(); } catch { /* not running */ }
    this.onState("idle");
    return this.finalText;
  }
}

// ------------------------------------------------------------------ speech

/** Turn LaTeX into words a speech engine can say (English phrasing; other languages get symbols stripped). */
export function latexToSpeech(tex, english = true) {
  let s = tex;
  const sub = (re, rep) => { s = s.replace(re, rep); };
  sub(/\\(?:left|right|displaystyle|,|;|!|quad|qquad)/g, " ");
  sub(/\\text\{([^{}]*)\}/g, " $1 ");
  sub(/\\mathrm\{([^{}]*)\}/g, " $1 ");
  if (english) {
    for (let k = 0; k < 4; k++) {
      sub(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, " $1 over $2 ");
      sub(/\\sqrt\[([^\]]*)\]\{([^{}]*)\}/g, " the $1 root of $2 ");
      sub(/\\sqrt\{([^{}]*)\}/g, " the square root of $1 ");
    }
    sub(/\^\{?\\circ\}?/g, " degrees");
    sub(/\^\{?2\}?/g, " squared");
    sub(/\^\{?3\}?/g, " cubed");
    sub(/\^\{([^{}]*)\}/g, " to the power of $1 ");
    sub(/\^(\w)/g, " to the power of $1 ");
    sub(/_\{([^{}]*)\}/g, " sub $1 ");
    sub(/_(\w)/g, " sub $1 ");
    const words = {
      times: "times", cdot: "times", div: "divided by", pm: "plus or minus", mp: "minus or plus",
      leq: "is less than or equal to", le: "is less than or equal to", geq: "is greater than or equal to",
      ge: "is greater than or equal to", neq: "is not equal to", ne: "is not equal to", approx: "is approximately",
      pi: "pi", theta: "theta", alpha: "alpha", beta: "beta", infty: "infinity", angle: "angle",
      triangle: "triangle", degree: "degrees", circ: "degrees", to: "to", rightarrow: "gives", Rightarrow: "so",
      implies: "which means", sum: "the sum of", int: "the integral of", lim: "the limit", log: "log", ln: "natural log",
      sin: "sine", cos: "cosine", tan: "tangent", perp: "is perpendicular to", parallel: "is parallel to",
    };
    sub(/\\([a-zA-Z]+)/g, (_, w) => ` ${words[w] ?? w} `);
    sub(/=/g, " equals ");
    sub(/</g, " is less than ");
    sub(/>/g, " is greater than ");
    sub(/\+/g, " plus ");
    sub(/(\S)\s*-\s*(\S)/g, "$1 minus $2");
    sub(/^\s*-/g, " negative ");
    sub(/\//g, " over ");
    sub(/(\d)\s*([a-zA-Z])\b/g, "$1 $2");
  } else {
    sub(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, " $1 / $2 ");
    sub(/\\([a-zA-Z]+)/g, " ");
  }
  sub(/[{}\\]/g, " ");
  return s.replace(/\s+/g, " ").trim();
}

/** Markdown + LaTeX + whiteboard blocks -> plain speakable text. */
export function toSpeech(md, english = true) {
  return md
    .replace(/```whiteboard[\s\S]*?(```|$)/g, english ? " (Look at the whiteboard.) " : " ")
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/\\\$/g, " dollars ")
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => ` ${latexToSpeech(t, english)}. `)
    .replace(/\$([^$\n]+?)\$/g, (_, t) => ` ${latexToSpeech(t, english)} `)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s*#+\s*/gm, "")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/[*_`|>#]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Speaks a reply while it streams in: feed it the growing raw text, and it speaks each
 * complete sentence as soon as it's safe (outside unfinished formulas/drawings).
 */
export class Speaker {
  constructor({ onDone } = {}) {
    this.onDone = onDone || (() => {});
    this.lang = "en-US";
    this.reset();
  }

  reset() {
    this.consumed = 0;
    this.queue = 0;
    this.finished = false;
  }

  get speaking() { return canSpeak && (speechSynthesis.speaking || this.queue > 0); }

  _voice() {
    const voices = speechSynthesis.getVoices();
    const base = this.lang.split("-")[0];
    return voices.find((v) => v.lang === this.lang && /natural|google|samantha|neural/i.test(v.name))
      || voices.find((v) => v.lang === this.lang)
      || voices.find((v) => v.lang.startsWith(base));
  }

  _say(text) {
    if (!canSpeak || !text) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = this.lang;
    const v = this._voice();
    if (v) u.voice = v;
    u.rate = 1.02;
    this.queue++;
    u.onend = u.onerror = () => {
      this.queue = Math.max(0, this.queue - 1);
      if (this.finished && this.queue === 0) this.onDone();
    };
    speechSynthesis.speak(u);
  }

  /** Call with the full text so far; speaks newly completed sentences. */
  feed(raw, { final = false } = {}) {
    const english = this.lang.startsWith("en");
    const rest = raw.slice(this.consumed);
    let cut = -1;
    if (final) cut = rest.length;
    else {
      // Last sentence boundary where formulas and code fences are balanced.
      const re = /[.!?:](?=\s)|\n/g;
      let m;
      while ((m = re.exec(rest))) {
        const seg = rest.slice(0, m.index + 1);
        const dollars = (seg.replace(/\\\$/g, "").match(/\$/g) || []).length;
        const fences = (seg.match(/```/g) || []).length;
        if (dollars % 2 === 0 && fences % 2 === 0) cut = m.index + 1;
      }
    }
    if (cut > 0) {
      const chunk = rest.slice(0, cut);
      this.consumed += cut;
      // Split long chunks into sentences (Chrome cuts off very long utterances).
      toSpeech(chunk, english).split(/(?<=[.!?])\s+/).forEach((s) => s.trim() && this._say(s));
    }
    if (final) {
      this.finished = true;
      if (this.queue === 0) this.onDone();
    }
  }

  speakAll(raw) {
    this.cancel();
    this.feed(raw, { final: true });
  }

  cancel() {
    if (canSpeak) speechSynthesis.cancel();
    this.reset();
  }
}
