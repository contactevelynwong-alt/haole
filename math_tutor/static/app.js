import { renderMessage, renderSnippet, sanitizeSvg, escapeHtml } from "./render.js";
import { Whiteboard } from "./board.js";
import { Listener, Speaker, LANG_CODES, canListen, canSpeak } from "./voice.js";

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

// ------------------------------------------------------------------ storage
const store = {
  get(k, d) { try { const v = localStorage.getItem("mathwise." + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("mathwise." + k, JSON.stringify(v)); } catch { /* private mode */ } },
};

// ------------------------------------------------------------------ state
const state = {
  history: [],          // Claude API messages (replayed unchanged each turn)
  mode: "guide",
  photo: null,          // data URL waiting to be sent
  attachBoard: false,
  busy: false,
  voiceMode: false,
  problemTitle: null,
};

const settings = store.get("settings", { grade: "High school (grades 9-12)", language: "English", autoSpeak: false });
const progress = store.get("progress", { asked: 0, problems: [], practice: {}, days: [] });

// ------------------------------------------------------------------ helpers
function toast(msg, ms = 2600) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), ms);
}

function scrollChat() {
  const m = $("#messages");
  m.scrollTop = m.scrollHeight;
}

function readFileAsDataURL(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}

function markActiveDay() {
  const today = new Date().toISOString().slice(0, 10);
  if (!progress.days.includes(today)) progress.days.push(today);
  progress.days = progress.days.slice(-400);
}

function saveProgress() { store.set("progress", progress); }

// ------------------------------------------------------------------ settings UI
const langSel = $("#language");
Object.keys(LANG_CODES).forEach((l) => langSel.add(new Option(l, l)));
$("#grade").value = settings.grade;
langSel.value = settings.language;
$("#auto-speak").checked = settings.autoSpeak;
$("#grade").onchange = (e) => { settings.grade = e.target.value; store.set("settings", settings); renderTopicChips(); };
langSel.onchange = (e) => { settings.language = e.target.value; store.set("settings", settings); speaker.lang = langCode(); };
$("#auto-speak").onchange = (e) => { settings.autoSpeak = e.target.checked; store.set("settings", settings); if (!e.target.checked) speaker.cancel(); };
const langCode = () => LANG_CODES[settings.language] || "en-US";

$$(".tab").forEach((b) => (b.onclick = () => {
  $$(".tab").forEach((x) => x.classList.toggle("active", x === b));
  $$(".tabpane").forEach((p) => p.classList.toggle("active", p.id === "tab-" + b.dataset.tab));
  if (b.dataset.tab === "progress") renderProgress();
}));

$$("#mode button").forEach((b) => (b.onclick = () => {
  state.mode = b.dataset.mode;
  $$("#mode button").forEach((x) => x.classList.toggle("active", x === b));
}));

// ------------------------------------------------------------------ whiteboard
const board = new Whiteboard({
  boardEl: $("#board"),
  canvas: $("#canvas"),
  tutorLayer: $("#tutor-layer"),
  onChange: () => {
    if (board.hasInk && !state.attachBoard) setAttachBoard(true);
    if (!board.hasInk && state.attachBoard) setAttachBoard(false);
  },
});

$$(".tool[data-tool]").forEach((b) => (b.onclick = () => {
  board.tool = b.dataset.tool;
  $$(".tool[data-tool]").forEach((x) => x.classList.toggle("active", x === b));
}));
$$(".color").forEach((b) => (b.onclick = () => {
  board.color = b.dataset.color;
  $$(".color").forEach((x) => x.classList.toggle("active", x === b));
  if (board.tool === "eraser") $(".tool[data-tool=pen]").click();
}));
$("#size").oninput = (e) => (board.size = +e.target.value);
$("#undo").onclick = () => board.undo();
$("#clear-marks").onclick = () => board.clearMarks();
$("#blank-board").onclick = () => board.blank();
$("#prev-drawing").onclick = () => board.prev();
$("#next-drawing").onclick = () => board.next();
$("#ask-board").onclick = () => {
  if (!board.hasInk && board.drawingIndex < 0) return toast("Draw something on the whiteboard first.");
  setAttachBoard(true);
  send($("#input").value);
};

function setAttachBoard(on) {
  state.attachBoard = on;
  $("#attach-board").classList.toggle("on", on);
  renderAttachments();
}
$("#attach-board").onclick = () => setAttachBoard(!state.attachBoard);

// ------------------------------------------------------------------ attachments
$("#photo-input").onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  if (!f.type.startsWith("image/")) return toast("Please choose an image.");
  state.photo = await readFileAsDataURL(f);
  renderAttachments();
};

// Paste a screenshot straight into the chat box.
$("#input").addEventListener("paste", async (e) => {
  const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
  if (!item) return;
  e.preventDefault();
  state.photo = await readFileAsDataURL(item.getAsFile());
  renderAttachments();
});

function renderAttachments() {
  const box = $("#attachments");
  box.innerHTML = "";
  if (state.photo) {
    const chip = document.createElement("div");
    chip.className = "chip";
    chip.innerHTML = `<img alt="photo"> Photo <button title="Remove">✕</button>`;
    chip.querySelector("img").src = state.photo;
    chip.querySelector("button").onclick = () => { state.photo = null; renderAttachments(); };
    box.append(chip);
  }
  if (state.attachBoard) {
    const chip = document.createElement("div");
    chip.className = "chip";
    chip.innerHTML = `🖍️ Whiteboard will be sent <button title="Don't send">✕</button>`;
    chip.querySelector("button").onclick = () => setAttachBoard(false);
    box.append(chip);
  }
}

// ------------------------------------------------------------------ chat rendering
function addUserBubble(text, images) {
  $("#welcome")?.remove();
  const el = document.createElement("div");
  el.className = "msg user md";
  if (images.length) {
    const t = document.createElement("div");
    t.className = "thumbs";
    images.forEach((src) => { const i = document.createElement("img"); i.src = src; t.append(i); });
    el.append(t);
  }
  const body = document.createElement("div");
  body.innerHTML = text ? renderSnippet(text) : "<i>(see image)</i>";
  el.append(body);
  $("#messages").append(el);
  scrollChat();
}

/** An assistant bubble that re-renders as text streams in, and pushes new drawings to the board. */
class AssistantBubble {
  constructor() {
    $(".quick")?.remove();
    this.raw = "";
    this.shown = 0; // drawings already sent to the whiteboard
    this.boardIndex = []; // drawing i in this message -> index on the whiteboard
    this.el = document.createElement("div");
    this.el.className = "msg assistant";
    this.body = document.createElement("div");
    this.body.className = "md typing";
    this.el.append(this.body);
    $("#messages").append(this.el);
    this.frame = null;
  }

  append(delta) {
    this.raw += delta;
    if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = null; this.render(true); });
  }

  render(streaming) {
    const { html, drawings } = renderMessage(this.raw, { streaming });
    const nearBottom = $("#messages").scrollHeight - $("#messages").scrollTop - $("#messages").clientHeight < 80;
    this.body.innerHTML = html;
    this.drawingsSvg = drawings.map(sanitizeSvg);
    this.body.querySelectorAll(".wb-slot").forEach((slot) => {
      const i = +slot.dataset.drawing;
      const svg = this.drawingsSvg[i];
      if (!svg) return slot.remove();
      const thumb = document.createElement("button");
      thumb.className = "wb-thumb";
      thumb.title = "Show on the whiteboard";
      thumb.innerHTML = svg;
      thumb.onclick = () => board.show(this.boardIndex[i] ?? 0);
      slot.replaceWith(thumb);
    });
    // New finished drawings go to the whiteboard (animated) as soon as they complete.
    while (this.shown < this.drawingsSvg.length) {
      const svg = this.drawingsSvg[this.shown];
      if (svg) { board.addDrawing(svg); this.boardIndex[this.shown] = board.drawings.length - 1; }
      this.shown++;
    }
    if (nearBottom) scrollChat();
  }

  finish() {
    cancelAnimationFrame(this.frame);
    this.render(false);
    this.body.classList.remove("typing");
    const tools = document.createElement("div");
    tools.className = "msg-tools";
    if (canSpeak) {
      const b = document.createElement("button");
      b.textContent = "🔊 Read aloud";
      b.onclick = () => { speaker.lang = langCode(); speaker.speakAll(this.raw); };
      tools.append(b);
    }
    const c = document.createElement("button");
    c.textContent = "📋 Copy";
    c.onclick = () => navigator.clipboard?.writeText(this.raw).then(() => toast("Copied"));
    tools.append(c);
    this.el.append(tools);
  }
}

function addQuickActions() {
  const q = document.createElement("div");
  q.className = "quick";
  const actions = {
    "💡 Hint": "Can I have a hint for the next step?",
    "➡️ Next step": "I think I've got that. What's the next step?",
    "🧒 Explain simpler": "I don't understand. Can you explain it more simply, with an example?",
    "🎨 Draw it": "Can you draw a picture on the whiteboard to help me see it?",
    "📝 Full solution": "Please show me the complete step-by-step solution now.",
    "🔁 Similar problem": "Give me a similar practice problem to try myself (don't solve it).",
  };
  for (const [label, text] of Object.entries(actions)) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = () => send(text);
    q.append(b);
  }
  $("#messages").append(q);
  scrollChat();
}

function addError(msg) {
  const el = document.createElement("div");
  el.className = "msg error";
  el.textContent = "⚠️ " + msg;
  $("#messages").append(el);
  scrollChat();
}

// ------------------------------------------------------------------ sending
async function* readSSE(response) {
  const reader = response.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) !== -1) {
      const chunk = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const ev = /^event: (.*)$/m.exec(chunk)?.[1];
      const data = /^data: (.*)$/m.exec(chunk)?.[1];
      if (ev && data) yield { event: ev, data: JSON.parse(data) };
    }
  }
}

function setBusy(b) {
  state.busy = b;
  $("#send").disabled = b;
  $("#ask-board").disabled = b;
}

async function send(text, { fromVoice = false } = {}) {
  text = (text || "").trim();
  if (state.busy) return;
  const wantsBoard = state.attachBoard && (board.hasInk || board.drawingIndex >= 0);
  if (!text && !state.photo && !wantsBoard) return;

  const boardImg = wantsBoard ? await board.toDataURL() : null;
  const photo = state.photo;
  addUserBubble(text, [photo, boardImg].filter(Boolean));
  $("#input").value = "";
  autoGrow();
  state.photo = null;
  setAttachBoard(false);
  board.dirty = false;
  setBusy(true);

  if (!state.history.length) {
    state.problemTitle = text ? text.slice(0, 90) : photo ? "📷 Photo problem" : "🖍️ Whiteboard problem";
    progress.problems.unshift({ title: state.problemTitle, at: Date.now() });
    progress.problems = progress.problems.slice(0, 50);
  }
  progress.asked++;
  markActiveDay();
  saveProgress();

  const speakIt = fromVoice || state.voiceMode || settings.autoSpeak;
  speaker.cancel();
  speaker.lang = langCode();
  const bubble = new AssistantBubble();
  let ok = false;
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        history: state.history, text, photo, board: boardImg, mode: state.mode,
        grade: settings.grade, language: settings.language, voice: fromVoice || state.voiceMode,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `Server error (${res.status})`);
    }
    for await (const { event, data } of readSSE(res)) {
      if (event === "delta") {
        bubble.append(data.text);
        if (speakIt) speaker.feed(bubble.raw);
      } else if (event === "done") {
        state.history.push(data.user, data.assistant);
        if (data.stop_reason === "refusal") bubble.append("\n\n_Sorry, I can't help with that one. Let's try another math question!_");
        if (data.stop_reason === "max_tokens") bubble.append("\n\n_(My answer got cut off — ask me to continue.)_");
        ok = true;
      } else if (event === "error") {
        throw new Error(data.message);
      }
    }
    if (!ok) throw new Error("The connection closed before the reply finished.");
  } catch (e) {
    if (!bubble.raw) bubble.el.remove();
    addError(e.message || String(e));
    speaker.cancel();
  } finally {
    bubble.finish();
    setBusy(false);
    if (ok) addQuickActions();
    if (speakIt && ok) speaker.feed(bubble.raw, { final: true }); // resumes listening when done
    else if (state.voiceMode) resumeListening();
  }
}

$("#send").onclick = () => send($("#input").value);
$("#input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send($("#input").value); }
});
function autoGrow() { const t = $("#input"); t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 160) + "px"; }
$("#input").addEventListener("input", autoGrow);

$$(".example").forEach((b) => {
  const raw = b.textContent;
  b.innerHTML = renderSnippet(raw).replace(/^<p>|<\/p>\s*$/g, "");
  b.onclick = () => send(raw);
});

function newProblem() {
  speaker.cancel();
  state.history = [];
  state.problemTitle = null;
  state.photo = null;
  setAttachBoard(false);
  board.reset();
  $("#messages").innerHTML = "";
  const w = document.createElement("div");
  w.className = "welcome";
  w.id = "welcome";
  w.innerHTML = "<h1>New problem</h1><p>Type it, snap a photo, draw it, or talk to me.</p>";
  $("#messages").append(w);
}
$("#new-problem").onclick = newProblem;

// ------------------------------------------------------------------ voice
const speaker = new Speaker({ onDone: () => { if (state.voiceMode) resumeListening(); } });
speaker.lang = langCode();

const transcriptBox = $("#live-transcript");
function showTranscript(finalText, interim) {
  transcriptBox.hidden = !(finalText || interim);
  transcriptBox.innerHTML = `🎙️ ${escapeHtml(finalText)} <span class="interim">${escapeHtml(interim)}</span>`;
}

// Dictation: mic button fills the text box live; you press send.
const dictation = new Listener({
  onTranscript: (f, i) => { $("#input").value = [f, i].filter(Boolean).join(" "); autoGrow(); },
  onState: (s) => {
    $("#mic").classList.toggle("listening", s === "listening");
    if (s === "denied") toast("Microphone permission was denied.");
  },
});
$("#mic").onclick = () => {
  if (!canListen) return toast("Speech recognition needs Chrome, Edge or Safari.");
  if (state.voiceMode) toggleVoiceMode();
  if (dictation.active) dictation.stop();
  else { speaker.cancel(); dictation.start(langCode()); }
};

// Voice conversation: hands-free. Talk, pause, it answers out loud, then listens again.
const conversation = new Listener({
  silenceMs: 1400,
  onTranscript: (f, i) => showTranscript(f, i),
  onSilence: (text) => {
    conversation.stop();
    transcriptBox.hidden = true;
    setVoiceStatus("Thinking…");
    send(text, { fromVoice: true }).then(() => { if (state.voiceMode && speaker.speaking) setVoiceStatus("Speaking… (tap ✋ to interrupt)"); });
  },
  onState: (s) => {
    if (s === "listening") setVoiceStatus("Listening… just talk, then pause.");
    if (s === "denied") { toast("Microphone permission was denied."); if (state.voiceMode) toggleVoiceMode(); }
  },
});

function setVoiceStatus(t) { $("#voice-status").textContent = t; }

function resumeListening() {
  if (!state.voiceMode || state.busy) return;
  conversation.start(langCode());
}

function toggleVoiceMode() {
  if (!canListen) return toast("Voice conversation needs Chrome, Edge or Safari.");
  state.voiceMode = !state.voiceMode;
  const btn = $("#voice-mode");
  btn.classList.toggle("on", state.voiceMode);
  if (state.voiceMode) {
    dictation.stop();
    btn.textContent = "✋ Stop voice conversation";
    resumeListening();
  } else {
    conversation.stop();
    speaker.cancel();
    transcriptBox.hidden = true;
    btn.textContent = "🗣️ Start voice conversation";
    setVoiceStatus("");
  }
}
$("#voice-mode").onclick = () => {
  // While the tutor is talking, the first tap interrupts it and listens again.
  if (state.voiceMode && speaker.speaking) { speaker.cancel(); resumeListening(); return; }
  toggleVoiceMode();
};
if (!canListen) { $("#mic").title = "Speech recognition isn't supported in this browser"; setVoiceStatus("Voice works in Chrome, Edge and Safari."); }
if (canSpeak) speechSynthesis.getVoices(); // warm up the voice list

// ------------------------------------------------------------------ practice
const TOPICS = {
  "Elementary (grades 1-5)": ["Addition & subtraction", "Times tables", "Long division", "Fractions", "Place value", "Telling time", "Word problems", "Area & perimeter"],
  "Middle school (grades 6-8)": ["Ratios & rates", "Percents", "Integers", "One-step equations", "Two-step equations", "Area of circles", "Pythagorean theorem", "Probability"],
  "High school (grades 9-12)": ["Linear equations", "Systems of equations", "Factoring quadratics", "Quadratic formula", "Exponent rules", "Logarithms", "Trigonometry", "Geometry proofs"],
  College: ["Limits", "Derivatives", "Integrals", "Series", "Matrices", "Eigenvalues", "Differential equations", "Statistics"],
};
let practice = null;
let practiceHistory = [];

function renderTopicChips() {
  const box = $("#topic-chips");
  box.innerHTML = "";
  (TOPICS[settings.grade] || []).forEach((t) => {
    const b = document.createElement("button");
    b.textContent = t;
    b.onclick = () => { $("#topic").value = t; newPractice(); };
    box.append(b);
  });
}
renderTopicChips();

async function postJSON(url, body) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Server error (${res.status})`);
  return data;
}

async function newPractice() {
  const topic = $("#topic").value.trim();
  if (!topic) return toast("Pick or type a topic first.");
  const btn = $("#gen-practice");
  btn.disabled = true;
  btn.textContent = "Creating…";
  try {
    practice = await postJSON("/api/practice", {
      topic, grade: settings.grade, difficulty: $("#difficulty").value, language: settings.language,
      avoid: practiceHistory,
    });
    practice.requestedTopic = topic;
    practiceHistory.push(practice.problem);
    $("#practice-card").hidden = false;
    $("#p-topic").textContent = `${practice.topic} · ${$("#difficulty").value}`;
    $("#p-problem").innerHTML = renderSnippet(practice.problem);
    $("#p-answer").value = "";
    $("#p-feedback").hidden = true;
    $("#p-solution-box").hidden = true;
    $("#p-answer").focus();
  } catch (e) {
    toast(e.message, 5000);
  } finally {
    btn.disabled = false;
    btn.textContent = "Give me a problem";
  }
}
$("#gen-practice").onclick = newPractice;
$("#p-next").onclick = newPractice;
$("#topic").addEventListener("keydown", (e) => { if (e.key === "Enter") newPractice(); });

async function checkPractice() {
  const answer = $("#p-answer").value.trim();
  if (!practice || !answer) return;
  const btn = $("#p-check");
  btn.disabled = true;
  btn.textContent = "Checking…";
  try {
    const { requestedTopic, ...problem } = practice;
    const g = await postJSON("/api/grade", { problem, answer, language: settings.language });
    const fb = $("#p-feedback");
    fb.hidden = false;
    fb.className = "feedback md " + (g.correct ? "ok" : "bad");
    fb.innerHTML = (g.correct ? "<b>✅ Correct!</b> " : "<b>Not quite.</b> ") + renderSnippet(g.feedback);
    if (!practice.graded) {
      practice.graded = true;
      const key = practice.topic || requestedTopic;
      const s = (progress.practice[key] ||= { tried: 0, correct: 0 });
      s.tried++;
      if (g.correct) s.correct++;
      markActiveDay();
      saveProgress();
    }
  } catch (e) {
    toast(e.message, 5000);
  } finally {
    btn.disabled = false;
    btn.textContent = "Check";
  }
}
$("#p-check").onclick = checkPractice;
$("#p-answer").addEventListener("keydown", (e) => { if (e.key === "Enter") checkPractice(); });
$("#p-solution").onclick = () => {
  if (!practice) return;
  const box = $("#p-solution-box");
  box.hidden = !box.hidden;
  box.innerHTML = `<p><b>Answer:</b> ${renderSnippet(practice.answer).replace(/^<p>|<\/p>\s*$/g, "")}</p>` + renderSnippet(practice.solution);
};
$("#p-hint").onclick = () => {
  if (!practice) return;
  newProblem();
  $(".tab[data-tab=tutor]").click();
  const mine = $("#p-answer").value.trim();
  send(`I'm working on this practice problem: ${practice.problem}` + (mine ? `\n\nMy answer was: ${mine}` : "") + "\n\nCan you guide me through it?");
};

// ------------------------------------------------------------------ progress
function streak() {
  const days = new Set(progress.days);
  let n = 0;
  const d = new Date();
  if (!days.has(d.toISOString().slice(0, 10))) d.setDate(d.getDate() - 1);
  while (days.has(d.toISOString().slice(0, 10))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

function renderProgress() {
  const tried = Object.values(progress.practice).reduce((a, s) => a + s.tried, 0);
  const correct = Object.values(progress.practice).reduce((a, s) => a + s.correct, 0);
  const stats = [
    [progress.problems.length, "problems worked on"],
    [progress.asked, "questions asked"],
    [tried, "practice problems tried"],
    [tried ? Math.round((100 * correct) / tried) + "%" : "–", "practice accuracy"],
    [streak() + " 🔥", "day streak"],
  ];
  $("#stats").innerHTML = stats.map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join("");
  $("#recent").innerHTML = progress.problems.length
    ? progress.problems.slice(0, 15).map((p) => `<li>${escapeHtml(p.title)}<span>${new Date(p.at).toLocaleDateString()}</span></li>`).join("")
    : '<li class="empty">No problems yet — ask the tutor something!</li>';
  const entries = Object.entries(progress.practice);
  $("#topic-stats").innerHTML = entries.length
    ? entries.map(([t, s]) => `<div class="bar"><span class="name" title="${escapeHtml(t)}">${escapeHtml(t)}</span><div class="track"><div class="fill" style="width:${(100 * s.correct) / s.tried}%"></div></div><span>${s.correct}/${s.tried}</span></div>`).join("")
    : '<p class="empty">Try some practice problems to see your strengths.</p>';
}
$("#reset-progress").onclick = () => {
  if (!confirm("Reset all progress on this device?")) return;
  Object.assign(progress, { asked: 0, problems: [], practice: {}, days: [] });
  saveProgress();
  renderProgress();
};
