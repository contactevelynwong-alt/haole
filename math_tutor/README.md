# Mathwise — AI math tutor powered by Claude

A Studdy-style math tutor web app. Students can type, photograph, draw or **speak**
a math problem, and Claude tutors them step by step — drawing on a shared whiteboard
when a picture helps, and talking back out loud.

## Features

**Tutor**
- **Three tutoring modes:** *Guide me* (Socratic hints, one step at a time, never just
  gives the answer), *Full steps* (complete worked solution with the "why"), and
  *Check my work* (finds the first mistake in the student's own work).
- **Photo input:** snap or upload a picture of homework (or paste a screenshot).
- **Quick actions** after each reply: Hint, Next step, Explain simpler, Draw it,
  Full solution, Similar problem.
- Math rendered with KaTeX; levels from elementary to college; 14 reply languages.

**Whiteboard**
- **Claude draws:** graphs, number lines, fraction bars, geometry figures and more
  appear on the whiteboard with a hand-drawn animation (and as thumbnails in chat).
  Browse earlier drawings with ‹ ›.
- **Student draws:** pen, straight line, highlighter, eraser, colors, undo. Draw a
  problem, work it by hand, or mark up the tutor's drawing — the board (tutor drawing
  + your ink) is sent to Claude as an image.

**Voice (real time)**
- 🎤 **Dictation:** live speech-to-text into the message box.
- 🗣️ **Voice conversation:** hands-free — talk, pause, and the tutor answers out loud
  sentence by sentence while it streams, then listens again. Tap to interrupt.
- 🔊 Read any reply aloud; formulas are spoken naturally ("x squared over 3").
- Uses the browser's Web Speech API (Chrome, Edge, Safari) — no extra API keys.

**Practice & progress**
- Generated practice problems by topic and difficulty, graded by Claude (accepts
  equivalent answers), with hints, worked solutions, and "get help from the tutor".
- Progress page: problems worked on, questions asked, practice accuracy by topic,
  day streak (stored in the browser).

## Run it

```bash
cd math_tutor
pip install -r requirements.txt
export ANTHROPIC_API_KEY=sk-ant-...      # from console.anthropic.com
uvicorn server:app --reload
```

Open http://localhost:8000. Voice needs `localhost` or HTTPS (browsers only allow
the microphone on secure origins).

## How it works

- `server.py` — FastAPI app: `/api/chat` (streams the reply over server-sent events),
  `/api/practice`, `/api/grade`, and the static frontend.
- `tutor.py` — all Claude calls (model `claude-opus-5-5`, adaptive thinking, prompt
  caching, structured outputs for practice/grading, server-side refusal fallback).
  The system prompt teaches Claude to draw by emitting ```` ```whiteboard ```` SVG blocks.
- `static/` — vanilla JS frontend: `app.js` (chat, practice, progress),
  `board.js` (whiteboard), `voice.js` (speech recognition + synthesis),
  `render.js` (markdown + KaTeX + SVG sanitizing). Libraries are vendored in
  `static/vendor/`.

The conversation history (including Claude's thinking blocks) is kept in the browser
and replayed unchanged each turn; nothing is stored on the server.
