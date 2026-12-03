import { describe, expect, it } from "vitest";
import { ClientMessage, ServerMessage } from "@/shared/protocol";

describe("WebSocket protocol", () => {
  it("accepts valid client messages", () => {
    expect(ClientMessage.safeParse({ type: "hello", lessonId: "abc" }).success).toBe(true);
    expect(ClientMessage.safeParse({ type: "user_text", text: "hi", action: "hint" }).success).toBe(true);
    expect(ClientMessage.safeParse({ type: "interrupt", spoken: "Let's", turn: 2, playedSeq: 3, reason: "voice" }).success).toBe(true);
  });
  it("rejects malformed client messages", () => {
    expect(ClientMessage.safeParse({ type: "user_text", action: "nope" }).success).toBe(false);
    expect(ClientMessage.safeParse({ type: "drop_tables" }).success).toBe(false);
    expect(ClientMessage.safeParse({ type: "hello" }).success).toBe(false);
  });
  it("validates server sentences and board ops", () => {
    expect(ServerMessage.safeParse({ type: "tutor_sentence", turn: 1, seq: 0, text: "Hello." }).success).toBe(true);
    expect(ServerMessage.safeParse({ type: "turn_end", turn: 1, seq: 4 }).success).toBe(true);
  });
});
