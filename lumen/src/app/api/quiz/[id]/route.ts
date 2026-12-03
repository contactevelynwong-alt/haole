import { eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { gradeAnswer, type QuizQuestion } from "@/server/study";
export const dynamic = "force-dynamic";
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await req.json();
  const db = getDb();
  const attempt = db.select().from(schema.quizAttempts).where(eq(schema.quizAttempts.id, id)).get();
  if (!attempt) return Response.json({ error: "not found" }, { status: 404 });
  const qs = attempt.questions as QuizQuestion[];
  const q = qs[b.index];
  if (!q) return Response.json({ error: "bad index" }, { status: 400 });
  try {
    const result = await gradeAnswer(q, String(b.answer ?? ""), b.image);
    const answers = [...(attempt.answers as any[])];
    const feedback = [...(attempt.feedback as any[])];
    answers[b.index] = b.image ? "(board work)" : b.answer;
    feedback[b.index] = result;
    const graded = feedback.filter(Boolean);
    const score = graded.reduce((a: number, f: any) => a + (Number(f.score) || 0), 0) / qs.length;
    db.update(schema.quizAttempts).set({ answers, feedback, score }).where(eq(schema.quizAttempts.id, id)).run();
    return Response.json(result);
  } catch (e: any) {
    return Response.json({ error: String(e?.message ?? e) }, { status: 502 });
  }
}
