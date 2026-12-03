// Claude access via the Claude Agent SDK, which uses the logged-in `claude` CLI's credentials.
// We deliberately strip ANTHROPIC_API_KEY from the child environment so the subscription login is used.
import { query, type Options, type SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { getDb, schema } from "./db";
import { eq } from "drizzle-orm";

export function claudeEnv(): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...process.env, CLAUDE_AGENT_SDK_CLIENT_APP: "lumen-tutor/0.1" };
  delete env.ANTHROPIC_API_KEY;
  return env;
}

export function userSettings(): Record<string, any> {
  try {
    const p = getDb().select().from(schema.profile).where(eq(schema.profile.id, 1)).get();
    return (p?.settings as Record<string, any>) ?? {};
  } catch {
    return {};
  }
}

/** Base options for every Claude call: no built-in tools, no user/project settings, our own system prompt. */
export function baseOptions(extra: Partial<Options> = {}): Options {
  const s = userSettings();
  return {
    tools: [],
    settingSources: [],
    env: claudeEnv(),
    cwd: process.cwd(),
    model: s.model || undefined,
    persistSession: false,
    ...extra,
  };
}

export type ImageBlock = { mediaType: "image/png" | "image/jpeg" | "image/webp" | "image/gif"; data: string };

export function userMessage(text: string, images: ImageBlock[] = [], documents: { name: string; text: string }[] = []): SDKUserMessage {
  const content: any[] = [];
  for (const img of images) content.push({ type: "image", source: { type: "base64", media_type: img.mediaType, data: img.data } });
  for (const d of documents) content.push({ type: "text", text: `<document name="${d.name}">\n${d.text}\n</document>` });
  content.push({ type: "text", text });
  return { type: "user", message: { role: "user", content }, parent_tool_use_id: null } as SDKUserMessage;
}

async function* once(m: SDKUserMessage) {
  yield m;
}

/** One-shot request: returns the final text. */
export async function askClaude(prompt: string, opts: { system?: string; images?: ImageBlock[]; documents?: { name: string; text: string }[]; effort?: Options["effort"]; signal?: AbortSignal } = {}): Promise<string> {
  const abortController = new AbortController();
  opts.signal?.addEventListener("abort", () => abortController.abort());
  const q = query({
    prompt: once(userMessage(prompt, opts.images, opts.documents)),
    options: baseOptions({ systemPrompt: opts.system ?? "You are a precise assistant inside a tutoring app.", maxTurns: 1, effort: opts.effort ?? "low", abortController }),
  });
  let text = "";
  let error: string | null = null;
  for await (const m of q) {
    if (m.type === "assistant") {
      for (const b of m.message.content as any[]) if (b.type === "text") text += b.text;
      if ((m as any).error) error = String((m as any).error);
    } else if (m.type === "result") {
      if (m.subtype === "success") text = m.result || text;
      else error = error ?? m.subtype;
    }
  }
  if (!text && error) throw new ClaudeError(error);
  if (looksUnauthenticated(text)) throw new ClaudeError(text, "auth");
  return text;
}

export class ClaudeError extends Error {
  constructor(message: string, public code: "auth" | "other" = "other") {
    super(message);
  }
}

export function looksUnauthenticated(text: string) {
  return /invalid api key|please run \/login|not logged in|authentication_error|oauth token (has )?expired|credit balance is too low/i.test(text);
}

/** Ask for JSON; tolerant of code fences and prose around the JSON. */
export async function askJson<T>(prompt: string, opts: Parameters<typeof askClaude>[1] = {}): Promise<T> {
  const text = await askClaude(prompt + "\n\nRespond with ONLY valid JSON. No code fences, no commentary.", opts);
  return parseJsonLoose<T>(text);
}

export function parseJsonLoose<T>(text: string): T {
  const cleaned = text.replace(/```(?:json)?/g, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.search(/[[{]/);
    const endObj = cleaned.lastIndexOf("}");
    const endArr = cleaned.lastIndexOf("]");
    const end = Math.max(endObj, endArr);
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error("Claude did not return JSON: " + text.slice(0, 200));
  }
}

// ---- Connection check (cached) ----
type Health = { ok: boolean; reason?: string; account?: Record<string, unknown>; checkedAt: number };
const g = globalThis as unknown as { __lumenHealth?: Health; __lumenHealthP?: Promise<Health> };

export async function checkClaude(force = false): Promise<Health> {
  if (!force && g.__lumenHealth?.ok && Date.now() - g.__lumenHealth.checkedAt < 30 * 60_000) return g.__lumenHealth;
  if (!force && g.__lumenHealthP) return g.__lumenHealthP;
  g.__lumenHealthP = (async () => {
    try {
      const text = await askClaude("Reply with exactly: OK", { effort: "low" });
      const h: Health = { ok: /ok/i.test(text) && !looksUnauthenticated(text), reason: /ok/i.test(text) ? undefined : text.slice(0, 200), checkedAt: Date.now() };
      g.__lumenHealth = h;
      return h;
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      const h: Health = {
        ok: false,
        reason: /ENOENT|spawn|executable/i.test(msg) ? "The Claude Code CLI could not be started. Install it with `npm i -g @anthropic-ai/claude-code`." : msg.slice(0, 300),
        checkedAt: Date.now(),
      };
      g.__lumenHealth = h;
      return h;
    } finally {
      g.__lumenHealthP = undefined;
    }
  })();
  return g.__lumenHealthP;
}
