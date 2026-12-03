# Lumen — a whiteboard tutor that talks, draws, and watches you work

Lumen is a 1:1 AI tutor that runs on your own computer. It talks you through a topic while drawing on a shared whiteboard, stroke by stroke and in step with its voice. You can draw at the same time, interrupt it by talking, and ask it to check your work. It circles the step you got wrong.

It uses **your existing Claude Code login** through the Claude Agent SDK. **No API key** is needed, and none is read (`ANTHROPIC_API_KEY` is removed from the SDK's environment on purpose).

## Setup

```bash
npm install && npm run dev
```

Open http://localhost:3000.

If Lumen can't find a Claude login, it shows a setup screen. To sign in:

```bash
claude
```

Sign in, then click **Retry**. Lumen listens on `127.0.0.1` only.

Requirements: Node 20 or later, a Claude Code login, and Chrome, Edge or Safari. Firefox works too, using Whisper for speech recognition.

## What's in it

- **Live lessons:**
  - The tutor speaks sentence by sentence while the rest of its reply is still being generated.
  - Its drawing is sequenced with its speech: text, LaTeX, step lists, graphs (with tangents, shading and sliders), number lines, tables, Venn diagrams, trees, flowcharts, timelines, molecules (SMILES) and code.
  - It also draws freehand shapes and arrows and annotates your work. It has its own cursor and ink color.
- **You draw too:**
  - Tools: pen (pressure-sensitive), highlighter, stroke and partial eraser, shapes, text, a math keyboard, sticky notes, laser pointer, and image paste.
  - Board: select and lasso, copy/paste, undo/redo of your own work, pages, minimap, pan and zoom, pinch.
  - Stylus palm rejection.
- **Voice:**
  - Speech recognition: the Web Speech API, or Whisper plus Silero VAD running in your browser.
  - Text-to-speech: Kokoro running in your browser, or your system voice.
  - Barge-in: start talking and the tutor fades out within 150 ms. It remembers exactly what you heard.
  - Echo detection warns you if its own voice is being picked up.
- **Co-working:**
  - About 2.5 s after you stop drawing, Lumen takes a look (at most once every 8 s) and only speaks if it's worth it.
  - **Check my work** (⌘↵) circles mistakes on the board.
  - It sees where your laser or selection is pointing.
  - A "Your turn" chip appears when it hands you the pen.
- **Teaching:**
  - Hint ladder (4 rungs), Socratic checks, "why this step?" and "explain differently" on any step.
  - Pace control, practice generator, a mistake log that later quizzes target, and learner notes the tutor keeps.
  - Glossary popovers, captions with word highlighting, Pomodoro timer, focus mode.
- **Bring material:** drop a homework photo, PDF, DOCX or notes, and the lesson plan is built around it. There's also an "I missed a class" mode.
- **After the lesson:**
  - A study guide you can save as PDF, five flashcards, and a replay of the board with a scrubber at 1×, 1.5× or 2×.
  - PNG/PDF board export.
  - FSRS spaced-repetition review (Space flips a card, 1–4 grades it).
  - Quizzes, including "solve on the board" questions graded from your handwriting.

## Keyboard

| Key | Action |
| --- | --- |
| Hold Space | Push-to-talk (push mode) / Space+drag to pan (always-listening mode) |
| Esc | Stop the tutor |
| ⌘/Ctrl+Enter | Check my work |
| V S P H E A R O T M N L | Select, lasso, pen, highlighter, eraser, arrow, rectangle, ellipse, text, math, sticky note, laser |
| ⌘Z / ⇧⌘Z | Undo / redo |
| F, 0, ? | Focus mode, zoom to fit, shortcut sheet |

## How it works

- `server.ts` runs Next.js and a WebSocket server (`/ws`) on the same port.
- Each lesson keeps one long-lived Agent SDK `query()` in streaming-input mode. The session is saved and resumed across reconnects and restarts.
- The tutor can't use any built-in tools. `allowedTools` lists only Lumen's in-process MCP board tools (`createSdkMcpServer` + Zod).
- Each tool returns an id and a bounding box. A layout helper keeps the board tidy and inside your view.
- Every streamed sentence and every tool's board operations get a sequence number. A tool's number is reserved the moment its call starts streaming. The browser plays them strictly in order, so drawing lines up with speech.
- An interrupt erases anything that was never shown, aborts the turn, and tells the tutor what you heard.
- Storage: SQLite (`data/lumen.db`, Drizzle). Uploads go in `data/uploads`.

## Scripts

- `npm run dev`: dev server (`PORT` overrides 3000)
- `npm run build && npm start`: production
- `npm test`: unit tests (Vitest)
- `npm run e2e`: Playwright smoke test against your real Claude login
- `npm run typecheck`

## Notes

- On first use, Kokoro (~90 MB) and Whisper models download from Hugging Face and jsDelivr, then stay cached in the browser. Until Kokoro is ready, Lumen uses your system voice.
- Use headphones if you want to interrupt by voice in always-listening mode. Echo cancellation helps, but speakers can still trigger it.
