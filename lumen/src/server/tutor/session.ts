// LiveSession: one long-lived Claude Agent SDK query per open lesson (streaming input mode),
// resumed from the lesson's saved SDK session id. Turns stream text (split into sentences) and
// board tool calls interleaved; every item gets a sequence number so the client can play speech
// and drawing in exactly the order Claude produced them.
import { query, type Query, type SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import type { WebSocket } from "ws";
import { and, desc, eq, isNull } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb, schema } from "../db";
import { baseOptions, looksUnauthenticated, userMessage, type ImageBlock } from "../claude";
import { BoardModel } from "./layout";
import { createTutorMcpServer, type Placement, type TutorHost } from "./tools";
import { ACTION_INSTRUCTIONS, CHECK_WORK_INSTRUCTION, GLANCE_INSTRUCTION, HINT_INSTRUCTIONS, TUTOR_SYSTEM_PROMPT } from "./prompt";
import { SentenceSplitter, isSilentMarker } from "@/shared/sentences";
import { revealDuration, type AnyBoardObject, type BBox, type BoardObjectType } from "@/shared/board";
import type { ClientMessage, ServerMessage, TutorBoardOp } from "@/shared/protocol";
import { newCard } from "@/shared/fsrs";
import { subjectOf } from "@/shared/subjects";

class Channel<T> implements AsyncIterable<T> {
  private items: T[] = [];
  private waiter: ((r: IteratorResult<T>) => void) | null = null;
  private closed = false;
  push(v: T) {
    if (this.closed) return;
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w({ value: v, done: false });
    } else this.items.push(v);
  }
  close() {
    this.closed = true;
    this.waiter?.({ value: undefined as any, done: true });
  }
  [Symbol.asyncIterator](): AsyncIterator<T> {
    return {
      next: () => {
        if (this.items.length) return Promise.resolve({ value: this.items.shift()!, done: false });
        if (this.closed) return Promise.resolve({ value: undefined as any, done: true });
        return new Promise((r) => (this.waiter = r));
      },
    };
  }
}

type TurnKind = "chat" | "glance" | "check_work" | "action" | "start";
interface PendingTurn {
  kind: TurnKind;
  text: string; // full prompt text including context
  images: ImageBlock[];
  documents?: { name: string; text: string }[];
}

const GLANCE_MIN_INTERVAL = 8000;

export class LiveSession implements TutorHost {
  readonly lessonId: string;
  board: BoardModel;
  private sockets = new Set<WebSocket>();
  private q: Query | null = null;
  private input: Channel<SDKUserMessage> | null = null;
  private turn = 0;
  private seq = 0;
  private busy = false;
  private discarding = false;
  private turnKind: TurnKind = "chat";
  private turnText = "";
  private splitter = new SentenceSplitter();
  private reserved = new Map<string, number[]>();
  private queue: PendingTurn[] = [];
  private pendingNote: string | null = null;
  private hintLevel = 0;
  private lastGlanceAt = 0;
  private objectSeq = new Map<string, { turn: number; seq: number }>();
  private toolNames: string[] = [];
  private startedAt = Date.now();
  private closeTimer: NodeJS.Timeout | null = null;
  private recapNeeded = false;
  private glossary: Record<string, string> = {};
  autoGlance: "off" | "your_turn" | "always" = "your_turn";
  private yourTurnActive = false;
  private sentAnyText = false;

  constructor(lessonId: string) {
    this.lessonId = lessonId;
    const db = getDb();
    const rows = db.select().from(schema.boardObjects).where(and(eq(schema.boardObjects.lessonId, lessonId), isNull(schema.boardObjects.deletedAt))).all();
    const lesson = this.lesson();
    this.board = new BoardModel(
      rows.map((r) => ({ id: r.id, page: r.page, author: r.author as any, type: r.type as any, bbox: r.bbox, data: r.data as any, createdAt: r.createdAt, duration: r.duration ?? undefined })) as AnyBoardObject[],
      lesson?.pages ?? 1,
    );
    const s = (db.select().from(schema.profile).where(eq(schema.profile.id, 1)).get()?.settings ?? {}) as any;
    if (s.autoGlance) this.autoGlance = s.autoGlance;
  }

  // ---------- plumbing ----------
  lesson() {
    return getDb().select().from(schema.lessons).where(eq(schema.lessons.id, this.lessonId)).get();
  }

  attach(ws: WebSocket) {
    if (this.closeTimer) clearTimeout(this.closeTimer), (this.closeTimer = null);
    this.sockets.add(ws);
    const lesson = this.lesson();
    if (!lesson) return this.sendTo(ws, { type: "error", message: "Lesson not found", code: "not_found" });
    const msgs = getDb().select().from(schema.messages).where(eq(schema.messages.lessonId, this.lessonId)).orderBy(schema.messages.id).all();
    if (lesson.status === "planned") getDb().update(schema.lessons).set({ status: "active", updatedAt: Date.now() }).where(eq(schema.lessons.id, this.lessonId)).run();
    this.sendTo(ws, {
      type: "ready",
      lessonId: this.lessonId,
      objects: [...this.board.objects.values()],
      page: this.board.page,
      pages: this.board.pages,
      messages: msgs.filter((m) => m.role !== "system").map((m) => ({ role: m.role, text: m.text, interrupted: m.interrupted })),
      plan: lesson.plan,
      currentStep: lesson.currentStep,
      completedSteps: lesson.completedSteps,
      glossary: this.glossary,
    });
    this.sendTo(ws, { type: "tutor_state", state: this.busy ? "thinking" : "idle" });
    this.startedAt = Date.now();
  }

  detach(ws: WebSocket) {
    this.sockets.delete(ws);
    this.logMinutes();
    if (this.sockets.size === 0) {
      this.closeTimer = setTimeout(() => this.dispose(), 60_000);
    }
  }

  private logMinutes() {
    const mins = (Date.now() - this.startedAt) / 60_000;
    this.startedAt = Date.now();
    if (mins < 0.05) return;
    const db = getDb();
    const lesson = this.lesson();
    if (lesson) db.update(schema.lessons).set({ minutes: lesson.minutes + mins, updatedAt: Date.now() }).where(eq(schema.lessons.id, this.lessonId)).run();
    const d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    db.$client.prepare("INSERT INTO study_log (day, minutes) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET minutes = minutes + excluded.minutes").run(day, mins);
  }

  dispose() {
    try {
      this.input?.close();
      this.q?.close();
    } catch {}
    this.q = null;
    this.input = null;
    sessions.delete(this.lessonId);
  }

  private broadcast(m: ServerMessage) {
    const s = JSON.stringify(m);
    for (const ws of this.sockets) if (ws.readyState === 1) ws.send(s);
  }
  private sendTo(ws: WebSocket, m: ServerMessage) {
    if (ws.readyState === 1) ws.send(JSON.stringify(m));
  }
  private state(state: "listening" | "thinking" | "speaking" | "drawing" | "idle" | "your_turn", detail?: string) {
    this.broadcast({ type: "tutor_state", state, detail });
  }

  // ---------- Claude query lifecycle ----------
  private ensureQuery() {
    if (this.q) return;
    const lesson = this.lesson();
    const { server, names } = createTutorMcpServer(this);
    this.toolNames = names;
    this.input = new Channel<SDKUserMessage>();
    const settings = (getDb().select().from(schema.profile).where(eq(schema.profile.id, 1)).get()?.settings ?? {}) as any;
    const resume = lesson?.sdkSessionId ?? undefined;
    this.q = query({
      prompt: this.input,
      options: baseOptions({
        systemPrompt: TUTOR_SYSTEM_PROMPT,
        mcpServers: { board: server },
        allowedTools: names,
        includePartialMessages: true,
        persistSession: true,
        resume,
        effort: settings.tutorEffort ?? "low",
      }),
    });
    const q = this.q;
    this.pump(q).catch((e) => this.onQueryError(q, e, Boolean(resume)));
  }

  private onQueryError(q: Query, e: unknown, wasResume: boolean) {
    if (this.q !== q) return;
    const msg = String((e as any)?.message ?? e);
    console.error("[lumen] tutor query error:", msg);
    this.q = null;
    this.input = null;
    const wasBusy = this.busy;
    this.busy = false;
    this.discarding = false;
    if (wasResume && /session|resume|not found|No conversation/i.test(msg)) {
      // The saved Claude session could not be resumed: start fresh with a recap.
      getDb().update(schema.lessons).set({ sdkSessionId: null }).where(eq(schema.lessons.id, this.lessonId)).run();
      this.recapNeeded = true;
      if (wasBusy && this.lastTurn) this.queue.unshift(this.lastTurn);
      this.drain();
      return;
    }
    this.broadcast({ type: "error", message: looksUnauthenticated(msg) ? "Claude is not signed in. Run `claude` in a terminal and sign in, then retry." : "The tutor hit an error: " + msg.slice(0, 200), code: looksUnauthenticated(msg) ? "auth" : "query" });
    this.broadcast({ type: "turn_end", turn: this.turn, seq: this.seq });
    this.state("idle");
  }

  private lastTurn: PendingTurn | null = null;

  private async pump(q: Query) {
    for await (const m of q) {
      if (this.q !== q) return;
      switch (m.type) {
        case "system":
          if ((m as any).subtype === "init" && m.session_id) {
            const lesson = this.lesson();
            if (lesson && lesson.sdkSessionId !== m.session_id) getDb().update(schema.lessons).set({ sdkSessionId: m.session_id }).where(eq(schema.lessons.id, this.lessonId)).run();
          }
          break;
        case "stream_event":
          if (!this.discarding) this.onStreamEvent(m.event as any);
          break;
        case "assistant": {
          const err = (m as any).error;
          if (err && !this.discarding) {
            const text = (m.message.content as any[]).map((b) => b.text ?? "").join(" ");
            if (looksUnauthenticated(text) || err === "authentication_failed") {
              this.broadcast({ type: "error", message: "Claude is not signed in. Run `claude` in a terminal and sign in, then click Retry.", code: "auth" });
            } else this.broadcast({ type: "error", message: text || String(err), code: "api" });
          }
          break;
        }
        case "result":
          this.onTurnEnd(m.subtype !== "success" && !this.discarding ? String((m as any).errors?.join?.(", ") ?? m.subtype) : null);
          break;
      }
    }
  }

  private onStreamEvent(e: any) {
    if (e.type === "message_start") {
      this.state("speaking");
    } else if (e.type === "content_block_start" && e.content_block?.type === "tool_use") {
      this.flushText();
      const name = String(e.content_block.name).replace("mcp__board__", "");
      if (!this.reserved.has(name)) this.reserved.set(name, []);
      this.reserved.get(name)!.push(this.seq++);
      this.state("drawing", String(e.content_block.name).replace("mcp__board__", ""));
    } else if (e.type === "content_block_start" && e.content_block?.type === "text") {
      if (this.turnText && !/\s$/.test(this.turnText)) this.turnText += " ";
    } else if (e.type === "content_block_delta" && e.delta?.type === "text_delta") {
      const t: string = e.delta.text;
      this.turnText += t;
      if (this.turnKind !== "glance") this.broadcast({ type: "tutor_token", turn: this.turn, text: t });
      for (const s of this.splitter.push(t)) this.emitSentence(s);
    } else if (e.type === "content_block_stop") {
      this.flushText();
    }
  }

  private flushText() {
    for (const s of this.splitter.flush()) this.emitSentence(s);
  }

  private emitSentence(text: string) {
    if (isSilentMarker(text) || /^<silent>/i.test(text)) return;
    const clean = text.replace(/<\/?silent>/gi, "").trim();
    if (!clean) return;
    this.sentAnyText = true;
    if (this.yourTurnActive) this.yourTurnActive = false;
    this.broadcast({ type: "tutor_sentence", turn: this.turn, seq: this.seq++, text: clean });
  }

  /** Emit board ops under the sequence number reserved when the tool call started streaming. */
  private emitOps(tool: string, ops: TutorBoardOp[], concurrent = false) {
    const q = this.reserved.get(tool);
    const seq = q?.length ? q.shift()! : this.seq++;
    for (const op of ops) if (op.op === "add") this.objectSeq.set(op.object.id, { turn: this.turn, seq });
    this.broadcast({ type: "tutor_board_op", turn: this.turn, seq, ops, concurrent });
  }

  private onTurnEnd(error: string | null) {
    this.flushText();
    const wasDiscarding = this.discarding;
    const text = this.turnText.trim();
    const silent = !this.sentAnyText;
    if (!wasDiscarding) {
      if (text && !isSilentMarker(text)) this.saveMessage("tutor", text.replace(/<\/?silent>/gi, "").trim(), false);
      this.broadcast({ type: "turn_end", turn: this.turn, seq: this.seq, silent });
      if (error && !silent) console.warn("[lumen] turn ended with", error);
      this.state(this.yourTurnActive ? "your_turn" : "idle");
    }
    this.busy = false;
    this.discarding = false;
    this.reserved = new Map();
    this.drain();
  }

  // ---------- turns ----------
  private enqueue(t: PendingTurn) {
    this.queue.push(t);
    this.drain();
  }

  private drain() {
    if (this.busy || !this.queue.length) return;
    this.ensureQuery();
    const t = this.queue.shift()!;
    this.lastTurn = t;
    this.busy = true;
    this.discarding = false;
    this.turn += 1;
    this.seq = 0;
    this.turnText = "";
    this.sentAnyText = false;
    this.reserved = new Map();
    this.splitter = new SentenceSplitter();
    this.turnKind = t.kind;
    this.broadcast({ type: "turn_start", turn: this.turn, kind: t.kind });
    if (t.kind !== "glance") this.state("thinking");
    let text = t.text;
    if (this.recapNeeded) {
      this.recapNeeded = false;
      text = this.recap() + "\n\n" + text;
    }
    this.input!.push(userMessage(text, t.images, t.documents));
  }

  /** Abort the in-flight turn (barge-in). */
  private interruptTurn() {
    if (!this.busy || this.discarding) return;
    this.discarding = true;
    this.q?.interrupt().catch(() => {});
  }

  private recap() {
    const msgs = getDb().select().from(schema.messages).where(eq(schema.messages.lessonId, this.lessonId)).orderBy(desc(schema.messages.id)).limit(24).all().reverse();
    if (!msgs.length) return "";
    return "<recap>The conversation so far in this lesson (your previous session could not be restored):\n" + msgs.map((m) => `${m.role === "user" ? "Student" : "You"}: ${m.text}`).join("\n") + "\n</recap>";
  }

  private buildContext(): string {
    const db = getDb();
    const lesson = this.lesson()!;
    const profile = db.select().from(schema.profile).where(eq(schema.profile.id, 1)).get();
    const opts = (lesson.options ?? {}) as any;
    const subject = subjectOf(lesson.subject);
    const mistakes = db.select().from(schema.mistakes).where(eq(schema.mistakes.subject, lesson.subject)).orderBy(desc(schema.mistakes.count)).limit(6).all();
    const plan = (lesson.plan ?? []).map((s, i) => `${lesson.completedSteps.includes(i) ? "[done]" : i === lesson.currentStep ? "[current]" : "[ ]"} ${i}. ${s.title}`).join("\n");
    const newWork = this.board.peekNewStudentRegion();
    const uploads = db.select().from(schema.uploads).where(eq(schema.uploads.lessonId, this.lessonId)).all();
    return `<context>
Lesson: "${lesson.title}" (${subject.label})${lesson.topic ? `. Topic/request: ${lesson.topic}` : ""}
Plan:
${plan || "(no plan; follow the student)"}
Student: ${profile?.name || "the student"}, level ${opts.level ?? profile?.grade ?? "High school"}. Goal: ${opts.goal ?? "understand"}. Teaching style: ${opts.style ?? profile?.style ?? "stepwise"}. Pace: ${opts.pace ?? "normal"}.${opts.mode === "missed_class" ? " Mode: the student missed a class; give a tailored catch-up mini-lesson." : ""}
${mistakes.length ? `Known mistake patterns in ${subject.label}: ${mistakes.map((m) => `${m.pattern} (x${m.count})`).join("; ")}. Weave practice on these in when relevant.` : ""}
${profile?.learnerNotes ? `What has worked for this student before: ${profile.learnerNotes}` : ""}
${uploads.length ? `Uploaded material: ${uploads.map((u) => u.filename).join(", ")} (provided at the start of the lesson).` : ""}
Board:
${this.board.describe()}
${newWork ? `New student work since your last turn in region (${newWork.x},${newWork.y}) size ${newWork.w}x${newWork.h}.` : ""}
</context>`;
  }

  private compose(instruction: string | null, said: string | null): string {
    const parts = [this.buildContext()];
    if (this.pendingNote) {
      parts.push(this.pendingNote);
      this.pendingNote = null;
    }
    if (instruction) parts.push(instruction);
    if (said) parts.push(`Student: ${said}`);
    this.board.takeNewStudentWork();
    return parts.join("\n\n");
  }

  private saveMessage(role: "user" | "tutor" | "system", text: string, interrupted: boolean) {
    if (!text) return;
    getDb().insert(schema.messages).values({ lessonId: this.lessonId, role, text, spoken: role === "tutor", interrupted, createdAt: Date.now() }).run();
    getDb().update(schema.lessons).set({ updatedAt: Date.now() }).where(eq(schema.lessons.id, this.lessonId)).run();
  }

  // ---------- client messages ----------
  async handle(msg: ClientMessage) {
    switch (msg.type) {
      case "user_speech_partial":
        return;
      case "user_speech_final":
      case "user_text": {
        const text = msg.text.trim();
        const action = msg.type === "user_text" ? msg.action ?? "chat" : "chat";
        const images: ImageBlock[] = [];
        if (msg.type === "user_text") {
          if (msg.image) images.push(msg.image);
          if (msg.images) images.push(...msg.images);
        } else if (msg.context?.image) images.push(msg.context.image);
        if (this.busy) {
          // talking over the tutor = barge-in
          this.interruptTurn();
          if (!this.pendingNote && this.turnText) this.pendingNote = `[You were interrupted by the student before you finished. You had said: "${this.turnText.slice(0, 600)}"]`;
        }
        this.queue = this.queue.filter((t) => t.kind !== "glance");
        this.yourTurnActive = false;
        let instruction: string | null = null;
        let kind: TurnKind = "chat";
        if (action === "check_work") {
          instruction = CHECK_WORK_INSTRUCTION;
          kind = "check_work";
        } else if (action === "hint") {
          instruction = HINT_INSTRUCTIONS[Math.min(this.hintLevel, 3)];
          this.hintLevel = Math.min(this.hintLevel + 1, 4);
          kind = "action";
        } else if (action === "start") {
          instruction = ACTION_INSTRUCTIONS.start;
          kind = "start";
        } else if (action !== "chat") {
          instruction = ACTION_INSTRUCTIONS[action] ?? null;
          if (action === "why_step" && msg.type === "user_text" && msg.context?.targetId) instruction += ` Step reference: object ${msg.context.targetId}${msg.context.stepIndex !== undefined ? `, step ${msg.context.stepIndex + 1}` : ""}.`;
          if (action === "jump_step" && msg.type === "user_text" && msg.context?.stepIndex !== undefined) {
            instruction += ` Step index ${msg.context.stepIndex}.`;
            getDb().update(schema.lessons).set({ currentStep: msg.context.stepIndex }).where(eq(schema.lessons.id, this.lessonId)).run();
          }
          kind = "action";
        }
        if (msg.type === "user_speech_final" && msg.context?.region) instruction = (instruction ? instruction + "\n" : "") + `[The student is pointing at / has selected region (${Math.round(msg.context.region.x)},${Math.round(msg.context.region.y)}) size ${Math.round(msg.context.region.w)}x${Math.round(msg.context.region.h)} while speaking${images.length ? "; it is shown in the image" : ""}. "This" or "here" refers to it.]`;
        if (msg.type === "user_text" && msg.context?.region && action === "chat") instruction = (instruction ? instruction + "\n" : "") + `[The student selected region (${Math.round(msg.context.region.x)},${Math.round(msg.context.region.y)}) size ${Math.round(msg.context.region.w)}x${Math.round(msg.context.region.h)}${images.length ? ", shown in the image" : ""}.]`;
        const visibleText = text || (action !== "chat" ? labelFor(action) : "");
        if (visibleText && action !== "start") {
          this.saveMessage("user", visibleText, false);
          this.broadcast({ type: "user_echo", text: visibleText });
        }
        let documents: { name: string; text: string }[] | undefined;
        if (action === "start") {
          // First turn: include uploaded material and photos.
          const ups = getDb().select().from(schema.uploads).where(eq(schema.uploads.lessonId, this.lessonId)).all();
          documents = ups.filter((u) => u.extractedText).map((u) => ({ name: u.filename, text: u.extractedText.slice(0, 60_000) }));
          const fs = await import("node:fs");
          for (const u of ups.filter((u) => u.mime.startsWith("image/"))) {
            try {
              images.push({ mediaType: (u.mime === "image/jpg" ? "image/jpeg" : u.mime) as any, data: fs.readFileSync(u.path).toString("base64") });
            } catch {}
          }
          if (images.length) instruction += " A photo of the student's problem or material is attached: read it carefully, write the problem cleanly on the board, and ask the student how they would start.";
        }
        this.enqueue({ kind, text: this.compose(instruction, action === "start" ? null : text || null), images, documents });
        return;
      }
      case "interrupt": {
        const unspokenIds: string[] = [];
        if (msg.turn !== undefined && msg.playedSeq !== undefined) {
          for (const [id, s] of this.objectSeq) if (s.turn === msg.turn && s.seq > msg.playedSeq) unspokenIds.push(id);
          if (unspokenIds.length) this.erase(unspokenIds, false);
        }
        const full = this.turnText || (this.lastSavedTutorText() ?? "");
        const spoken = msg.spoken.trim();
        this.pendingNote = `[You were interrupted mid-explanation. The student heard you say: "${spoken.slice(-600) || "(nothing yet)"}".${full && spoken.length < full.length ? ` They did not hear the rest of what you had planned.` : ""}${unspokenIds.length ? ` Board objects not yet shown were removed: ${unspokenIds.join(", ")}.` : ""} Briefly acknowledge and respond to what they say next.]`;
        if (this.busy) {
          this.interruptTurn();
          if (spoken) this.saveMessage("tutor", spoken, true);
        } else if (spoken) {
          // Turn had finished generating but playback was cut: mark the stored message as interrupted.
          const last = getDb().select().from(schema.messages).where(and(eq(schema.messages.lessonId, this.lessonId), eq(schema.messages.role, "tutor"))).orderBy(desc(schema.messages.id)).limit(1).get();
          if (last) getDb().update(schema.messages).set({ text: spoken, interrupted: true }).where(eq(schema.messages.id, last.id)).run();
        }
        this.state("listening");
        return;
      }
      case "board_delta":
        for (const d of msg.deltas) this.applyStudentDelta(d);
        return;
      case "board_snapshot": {
        if (msg.reason === "thumbnail") {
          getDb().update(schema.lessons).set({ thumbnail: `data:${msg.image.mediaType};base64,${msg.image.data}` }).where(eq(schema.lessons.id, this.lessonId)).run();
          return;
        }
        if (msg.reason === "glance") {
          const now = Date.now();
          if (this.autoGlance === "off" || this.busy || this.queue.length || now - this.lastGlanceAt < GLANCE_MIN_INTERVAL) return;
          if (this.autoGlance === "your_turn" && !this.yourTurnActive) return;
          if (!this.board.peekNewStudentRegion()) return;
          this.lastGlanceAt = now;
          this.enqueue({ kind: "glance", text: this.compose(GLANCE_INSTRUCTION + (msg.summary ? `\n${msg.summary}` : ""), null), images: [msg.image] });
        }
        return;
      }
      case "settings":
        if (msg.autoGlance) this.autoGlance = msg.autoGlance;
        return;
      case "playback_done":
      case "hello":
      case "ping":
        return;
    }
  }

  private lastSavedTutorText() {
    return getDb().select().from(schema.messages).where(and(eq(schema.messages.lessonId, this.lessonId), eq(schema.messages.role, "tutor"))).orderBy(desc(schema.messages.id)).limit(1).get()?.text;
  }

  private applyStudentDelta(d: Extract<ClientMessage, { type: "board_delta" }>["deltas"][number]) {
    const db = getDb();
    switch (d.kind) {
      case "add": {
        const o = { ...d.object, author: "student" } as AnyBoardObject;
        this.board.add(o);
        this.persistObject(o);
        if (this.yourTurnActive || this.autoGlance === "always") this.state("your_turn");
        break;
      }
      case "update": {
        const o = this.board.objects.get(d.id);
        if (!o) return;
        if (d.bbox) o.bbox = d.bbox;
        if (d.data) o.data = { ...(o.data as any), ...d.data };
        this.persistObject(o);
        break;
      }
      case "remove": {
        const removed = this.board.remove(d.ids);
        const now = Date.now();
        for (const id of removed) db.update(schema.boardObjects).set({ deletedAt: now }).where(and(eq(schema.boardObjects.lessonId, this.lessonId), eq(schema.boardObjects.id, id))).run();
        break;
      }
      case "measure": {
        const o = this.board.objects.get(d.id);
        if (!o) return;
        o.bbox = d.bbox;
        db.update(schema.boardObjects).set({ bbox: d.bbox }).where(and(eq(schema.boardObjects.lessonId, this.lessonId), eq(schema.boardObjects.id, d.id))).run();
        break;
      }
      case "page":
        this.board.page = d.page;
        if (d.page + 1 > this.board.pages) this.setPages(d.page + 1);
        break;
      case "camera":
        this.board.viewport = d.viewport;
        break;
      case "clear_student": {
        const ids = this.board.onPage(d.page).filter((o) => o.author === "student").map((o) => o.id);
        this.applyStudentDelta({ kind: "remove", ids });
        break;
      }
    }
  }

  private setPages(n: number) {
    this.board.pages = n;
    getDb().update(schema.lessons).set({ pages: n }).where(eq(schema.lessons.id, this.lessonId)).run();
  }

  private persistObject(o: AnyBoardObject) {
    getDb()
      .insert(schema.boardObjects)
      .values({ id: o.id, lessonId: this.lessonId, page: o.page, author: o.author, type: o.type, bbox: o.bbox, data: o.data as any, createdAt: o.createdAt, duration: o.duration ?? null })
      .onConflictDoUpdate({ target: [schema.boardObjects.lessonId, schema.boardObjects.id], set: { bbox: o.bbox, data: o.data as any, page: o.page, deletedAt: null } })
      .run();
  }

  // ---------- TutorHost (called by MCP tool handlers) ----------
  private guard() {
    if (this.discarding) throw new Error("Interrupted by the student; stop and wait for their message.");
  }

  addObject(type: BoardObjectType, data: any, p: Placement) {
    this.guard();
    const size = p.width && p.height ? { w: p.width, h: p.height } : this.board.sizeFor(type, data);
    const bbox = this.board.place(size.w, size.h, { x: p.x, y: p.y, place: p.place, avoidOverlap: type !== "mark" && p.x === undefined });
    const o = { id: this.board.nextId("t"), page: this.board.page, author: "tutor", type, bbox, data, createdAt: Date.now(), duration: revealDuration(type, data) } as AnyBoardObject;
    this.board.add(o);
    this.persistObject(o);
    const ops: TutorBoardOp[] = [];
    // Auto-focus when the object is outside the student's viewport.
    const vp = this.board.viewport;
    if (bbox.y + bbox.h > vp.y + vp.h - 20 || bbox.x + bbox.w > vp.x + vp.w || bbox.y < vp.y || bbox.x < vp.x) {
      ops.push({ op: "focus", bbox: { x: Math.min(vp.x, bbox.x - 40), y: Math.max(0, bbox.y + bbox.h - vp.h + 120), w: vp.w, h: vp.h } });
      this.board.viewport = { ...vp, y: Math.max(0, bbox.y + bbox.h - vp.h + 120) };
    }
    ops.push({ op: "add", object: o as any, concurrent: p.withSpeech });
    this.emitOps(p.tool ?? "", ops, p.withSpeech);
    return { id: o.id, bbox, page: o.page };
  }

  updateObject(id: string, patch: { data?: any; bbox?: Partial<BBox>; tool?: string }) {
    this.guard();
    const o = this.board.objects.get(id);
    if (!o) return null;
    if (patch.data) o.data = { ...(o.data as any), ...patch.data };
    if (patch.bbox) o.bbox = { ...o.bbox, ...patch.bbox };
    this.persistObject(o);
    this.emitOps(patch.tool ?? "update", [{ op: "update", id, bbox: o.bbox, data: o.data }]);
    return { id, bbox: o.bbox };
  }

  erase(ids: string[], emit = true) {
    if (emit) this.guard();
    const removed = this.board.remove(ids);
    const now = Date.now();
    for (const id of removed) getDb().update(schema.boardObjects).set({ deletedAt: now }).where(and(eq(schema.boardObjects.lessonId, this.lessonId), eq(schema.boardObjects.id, id))).run();
    if (emit) this.emitOps("erase", [{ op: "erase", ids: removed }]);
    return removed;
  }

  newPage(title?: string) {
    this.guard();
    const page = this.board.pages;
    this.setPages(page + 1);
    this.board.page = page;
    this.board.viewport = { ...this.board.viewport, x: 0, y: 0 };
    const ops: TutorBoardOp[] = [{ op: "new_page", page, title }];
    if (title) {
      const data = { text: title, size: 40, font: "hand" };
      const size = this.board.sizeFor("text", data);
      const o = { id: this.board.nextId("t"), page, author: "tutor", type: "text", bbox: { x: 80, y: 60, w: size.w, h: size.h }, data, createdAt: Date.now(), duration: revealDuration("text", data) } as AnyBoardObject;
      this.board.add(o);
      this.persistObject(o);
      ops.push({ op: "add", object: o as any });
    }
    this.emitOps("new_page", ops);
    return page;
  }

  focus(bbox: BBox) {
    this.guard();
    this.board.viewport = { ...this.board.viewport, x: bbox.x, y: bbox.y };
    this.emitOps("focus_area", [{ op: "focus", bbox }]);
  }

  pointTo(targetId?: string, at?: [number, number]) {
    this.guard();
    let p = at;
    if (targetId) {
      const b = this.getBBox(targetId);
      if (!b) return { ok: false, error: "unknown target_id" };
      p = [b.x + b.w / 2, b.y + b.h / 2];
    }
    if (!p) return { ok: false, error: "give target_id or at" };
    this.emitOps("point_to", [{ op: "point", targetId, at: p }]);
    return { ok: true };
  }

  getBBox(id: string) {
    return this.board.objects.get(id)?.bbox ?? null;
  }

  yourTurn(prompt: string, area?: BBox) {
    this.guard();
    const a = area ?? { x: 80, y: this.board.nextRowY() + 10, w: Math.min(900, this.board.columnWidth), h: 260 };
    this.yourTurnActive = true;
    this.hintLevel = 0;
    this.emitOps("your_turn", [{ op: "your_turn", prompt, area: a }]);
    return a;
  }

  markStep(index: number) {
    const lesson = this.lesson();
    if (!lesson) return "no lesson";
    const completed = [...new Set([...lesson.completedSteps, index])].sort((a, b) => a - b);
    const next = Math.min(Math.max(index + 1, lesson.currentStep), Math.max(0, lesson.plan.length - 1));
    const done = completed.length >= lesson.plan.length && lesson.plan.length > 0;
    getDb().update(schema.lessons).set({ completedSteps: completed, currentStep: next, updatedAt: Date.now() }).where(eq(schema.lessons.id, this.lessonId)).run();
    this.emitOps("add_step_marker", [{ op: "step", step: next, completed }]);
    return done ? "All plan steps complete. Offer a quick recap and suggest ending the lesson." : `Step ${index} complete. Current step is now ${next}: ${lesson.plan[next]?.title ?? ""}`;
  }

  /** Tools with no visible effect still release their sequence slot so playback never stalls. */
  release(tool: string) {
    if (this.discarding) return;
    this.emitOps(tool, []);
  }

  logMistake(pattern: string) {
    this.release("log_mistake");
    const db = getDb();
    const subject = this.lesson()?.subject ?? "other";
    const existing = db.select().from(schema.mistakes).where(eq(schema.mistakes.subject, subject)).all().find((m) => m.pattern.toLowerCase() === pattern.toLowerCase().trim());
    if (existing) db.update(schema.mistakes).set({ count: existing.count + 1, lastSeen: Date.now() }).where(eq(schema.mistakes.id, existing.id)).run();
    else db.insert(schema.mistakes).values({ subject, pattern: pattern.trim(), count: 1, lastSeen: Date.now() }).run();
  }

  rememberWhatWorks(note: string) {
    this.release("remember_what_works");
    const db = getDb();
    const p = db.select().from(schema.profile).where(eq(schema.profile.id, 1)).get();
    const notes = ((p?.learnerNotes ?? "") + (p?.learnerNotes ? " | " : "") + note.trim()).slice(-1500);
    db.update(schema.profile).set({ learnerNotes: notes }).where(eq(schema.profile.id, 1)).run();
  }

  makeFlashcard(front: string, back: string) {
    this.release("make_flashcard");
    const lesson = this.lesson();
    const c = newCard();
    getDb()
      .insert(schema.flashcards)
      .values({ id: nanoid(10), lessonId: this.lessonId, subject: lesson?.subject ?? "other", front, back, stability: c.stability, difficulty: c.difficulty, reps: 0, lapses: 0, state: "new", due: c.due, lastReview: null, createdAt: Date.now() })
      .run();
  }

  defineTerm(term: string, definition: string) {
    this.release("define_term");
    this.glossary[term.toLowerCase()] = definition;
    this.broadcast({ type: "glossary", term, definition });
  }

  nextRowY() {
    return this.board.nextRowY();
  }
}

function labelFor(action: string) {
  return (
    {
      check_work: "Check my work",
      hint: "Give me a hint",
      next_step: "Show next step",
      slower: "Slower, please",
      faster: "Faster, please",
      explain_differently: "Explain it differently",
      practice_more: "Give me 3 more like this",
      why_step: "Why this step?",
      jump_step: "Let's go to this step",
    } as Record<string, string>
  )[action] ?? action;
}

const g = globalThis as unknown as { __lumenSessions?: Map<string, LiveSession> };
export const sessions: Map<string, LiveSession> = (g.__lumenSessions ??= new Map());

export function getSession(lessonId: string) {
  let s = sessions.get(lessonId);
  if (!s) {
    s = new LiveSession(lessonId);
    sessions.set(lessonId, s);
  }
  return s;
}
