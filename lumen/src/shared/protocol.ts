// The real-time session protocol, shared by client and server. Every frame is validated with Zod.
import { z } from "zod";

export const TutorState = z.enum(["listening", "thinking", "speaking", "drawing", "idle", "your_turn"]);
export type TutorState = z.infer<typeof TutorState>;

const BBox = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });

const BoardObjectZ = z.object({
  id: z.string(),
  page: z.number(),
  author: z.enum(["tutor", "student"]),
  type: z.string(),
  bbox: BBox,
  data: z.any(),
  createdAt: z.number(),
  duration: z.number().optional(),
});

export const BoardDelta = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("add"), object: BoardObjectZ }),
  z.object({ kind: z.literal("update"), id: z.string(), bbox: BBox.optional(), data: z.any().optional() }),
  z.object({ kind: z.literal("remove"), ids: z.array(z.string()) }),
  z.object({ kind: z.literal("measure"), id: z.string(), bbox: BBox }),
  z.object({ kind: z.literal("page"), page: z.number() }),
  z.object({ kind: z.literal("camera"), viewport: BBox }),
  z.object({ kind: z.literal("clear_student"), page: z.number() }),
]);
export type BoardDelta = z.infer<typeof BoardDelta>;

export const TutorBoardOp = z.discriminatedUnion("op", [
  z.object({ op: z.literal("add"), object: BoardObjectZ, concurrent: z.boolean().optional() }),
  z.object({ op: z.literal("update"), id: z.string(), bbox: BBox.optional(), data: z.any().optional() }),
  z.object({ op: z.literal("erase"), ids: z.array(z.string()) }),
  z.object({ op: z.literal("new_page"), page: z.number(), title: z.string().optional() }),
  z.object({ op: z.literal("focus"), bbox: BBox, page: z.number().optional() }),
  z.object({ op: z.literal("point"), targetId: z.string().optional(), at: z.tuple([z.number(), z.number()]) }),
  z.object({ op: z.literal("your_turn"), prompt: z.string().optional(), area: BBox.optional() }),
  z.object({ op: z.literal("step"), step: z.number(), completed: z.array(z.number()) }),
]);
export type TutorBoardOp = z.infer<typeof TutorBoardOp>;

export const ImagePayload = z.object({ mediaType: z.enum(["image/png", "image/jpeg", "image/webp", "image/gif"]), data: z.string() });

// ---- client -> server
export const ClientMessage = z.discriminatedUnion("type", [
  z.object({ type: z.literal("hello"), lessonId: z.string() }),
  z.object({ type: z.literal("user_speech_partial"), text: z.string() }),
  z.object({
    type: z.literal("user_speech_final"),
    text: z.string(),
    context: z.object({ region: BBox.optional(), laser: z.array(z.tuple([z.number(), z.number()])).optional(), image: ImagePayload.optional() }).optional(),
  }),
  z.object({
    type: z.literal("user_text"),
    text: z.string(),
    action: z.enum(["chat", "check_work", "hint", "next_step", "slower", "faster", "explain_differently", "practice_more", "why_step", "jump_step", "start"]).optional(),
    image: ImagePayload.optional(),
    images: z.array(ImagePayload).optional(),
    context: z.object({ region: BBox.optional(), targetId: z.string().optional(), stepIndex: z.number().optional() }).optional(),
  }),
  z.object({ type: z.literal("board_delta"), deltas: z.array(BoardDelta) }),
  z.object({ type: z.literal("board_snapshot"), reason: z.enum(["glance", "check_work", "region", "thumbnail"]), image: ImagePayload, region: BBox, summary: z.string().optional() }),
  z.object({ type: z.literal("interrupt"), spoken: z.string(), turn: z.number().optional(), playedSeq: z.number().optional(), reason: z.enum(["voice", "button", "escape", "text"]).optional() }),
  z.object({ type: z.literal("playback_done"), turn: z.number() }),
  z.object({ type: z.literal("settings"), autoGlance: z.enum(["off", "your_turn", "always"]).optional(), pace: z.enum(["slow", "normal", "fast"]).optional() }),
  z.object({ type: z.literal("ping") }),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;

// ---- server -> client
export const ServerMessage = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("ready"),
    lessonId: z.string(),
    objects: z.array(BoardObjectZ),
    page: z.number(),
    pages: z.number(),
    messages: z.array(z.object({ role: z.string(), text: z.string(), interrupted: z.boolean().optional() })),
    plan: z.any(),
    currentStep: z.number(),
    completedSteps: z.array(z.number()),
    glossary: z.record(z.string(), z.string()).optional(),
  }),
  z.object({ type: z.literal("tutor_token"), turn: z.number(), text: z.string() }),
  z.object({ type: z.literal("tutor_sentence"), turn: z.number(), seq: z.number(), text: z.string(), terms: z.array(z.string()).optional() }),
  z.object({ type: z.literal("tutor_board_op"), turn: z.number(), seq: z.number(), ops: z.array(TutorBoardOp), concurrent: z.boolean().optional() }),
  z.object({ type: z.literal("tutor_state"), state: TutorState, detail: z.string().optional() }),
  z.object({ type: z.literal("turn_end"), turn: z.number(), seq: z.number(), silent: z.boolean().optional() }),
  z.object({ type: z.literal("turn_start"), turn: z.number(), kind: z.string() }),
  z.object({ type: z.literal("lesson_step"), step: z.number(), completed: z.array(z.number()) }),
  z.object({ type: z.literal("user_echo"), text: z.string() }),
  z.object({ type: z.literal("request_snapshot"), reason: z.enum(["glance", "check_work", "region", "thumbnail"]), region: BBox.optional() }),
  z.object({ type: z.literal("glossary"), term: z.string(), definition: z.string() }),
  z.object({ type: z.literal("error"), message: z.string(), code: z.string().optional() }),
  z.object({ type: z.literal("pong") }),
]);
export type ServerMessage = z.infer<typeof ServerMessage>;
