import { desc } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { generateQuiz } from "@/server/study";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
export async function GET() {
  return Response.json(getDb().select().from(schema.quizAttempts).orderBy(desc(schema.quizAttempts.createdAt)).limit(30).all());
}
export async function POST(req: Request) {
  const b = await req.json();
  try {
    return Response.json(await generateQuiz({ lessonId: b.lessonId, topic: b.topic, count: b.count }));
  } catch (e: any) {
    return Response.json({ error: String(e?.message ?? e) }, { status: 502 });
  }
}
