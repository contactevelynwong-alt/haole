# Lumen: build progress

## Phase 1: Scaffold ✅
- [x] Next 15 App Router, TS, Tailwind v4, custom `server.ts` with `ws` on the same port (localhost only)
- [x] Claude Agent SDK on the Claude Code login; `ANTHROPIC_API_KEY` removed from the env; `/api/health` check
- [x] Sign-in setup screen ("Run `claude` in a terminal and sign in, then click Retry")
- [x] SQLite + Drizzle schema; uploads saved to `data/uploads`

## Phase 2: Whiteboard ✅
- [x] Infinite pan/zoom, pinch, minimap, pages, backgrounds (blank, grid, dots, lined)
- [x] Pen (pressure, perfect-freehand), highlighter, stroke and partial eraser, shapes, text, math keyboard, sticky notes, laser, image paste, 10 colors
- [x] Select, lasso, move, resize, copy/paste, the student's own undo/redo, PNG/PDF export
- [x] Stylus palm rejection

## Phase 3: Tutor drawing ✅
- [x] In-process MCP board tools (30+); `allowedTools` limited to these
- [x] Each tool returns an id and bbox; layout helper (no overlaps, stays in view, relative placement)
- [x] Sequenced playback: speech and drawing interleaved; tutor cursor and ink color

## Phase 4: Voice ✅
- [x] Speech-to-text: Web Speech API, with a Whisper + Silero VAD fallback
- [x] Text-to-speech: Kokoro (web worker), with a speechSynthesis fallback; sentence-level streaming
- [x] Barge-in (150 ms fade, abort, what the student heard is recorded); echo detection with a headphones tip

## Phase 5: Co-working ✅
- [x] Auto-glance after the student pauses (rate-limited; the tutor can stay silent)
- [x] Check my work → marks and circles on the student's work
- [x] Laser/selection context and the "Your turn" chip

## Phase 6: Lessons ✅
- [x] Home: greeting, input (type, dictate, paste, drop), quick-start chips, stats, continue cards, subjects
- [x] /lesson/new: editable plan (reorder, edit, add/remove), options, missed-class mode, skip-plan start
- [x] Homework photo → plan and lesson built around that exact problem
- [x] Lesson page: plan rail, transcript with glossary, dock, captions, shortcuts, focus mode, Pomodoro, mobile and tablet sheets

## Phase 7: Study tools ✅
- [x] Study guide (print to PDF) + 5 flashcards when a lesson ends
- [x] Replay with scrubber at 1×/1.5×/2×; final board export
- [x] FSRS review (Space, 1–4); flashcards from a board selection
- [x] Quizzes (multiple choice, short answer, solve on the board) graded by Claude; quiz history; mistake log feeds quizzes

## Phase 8: Polish ✅
- [x] Paper (light) and chalkboard (dark) themes, orb avatar, frosted-glass panels, reduced motion
- [x] Checked in a browser: desktop 1440 / 1280, iPad portrait and landscape, light and dark

## Phase 9: Verify ✅
- [x] `npm test`: 17 unit tests (sentence splitter, FSRS, layout, protocol)
- [x] `npm run e2e`: Playwright smoke test against the real login — plan → lesson speaks and draws (first sentence about 2.9 s, dev mode) → student answers wrong → Check my work circles it → End & summarize → study guide → flashcards → review
- [x] Interrupt test
- [x] README
