import { proposePlan } from "@/server/study";
import { uploadsFor } from "@/server/files";
import { ClaudeError } from "@/server/claude";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  const b = await req.json();
  try {
    const plan = await proposePlan({ topic: String(b.topic ?? ""), level: b.level ?? "High school", goal: b.goal ?? "understand", style: b.style ?? "stepwise", mode: b.mode, uploads: uploadsFor(b.uploadIds ?? []) });
    return Response.json(plan);
  } catch (e: any) {
    return Response.json({ error: String(e?.message ?? e), code: e instanceof ClaudeError ? e.code : "other" }, { status: 502 });
  }
}
