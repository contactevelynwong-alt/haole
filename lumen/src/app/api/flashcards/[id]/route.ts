import { eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { review, type Grade } from "@/shared/fsrs";
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { grade } = await req.json();
  const db = getDb();
  const c = db.select().from(schema.flashcards).where(eq(schema.flashcards.id, id)).get();
  if (!c) return Response.json({ error: "not found" }, { status: 404 });
  const next = review({ stability: c.stability, difficulty: c.difficulty, reps: c.reps, lapses: c.lapses, state: c.state as any, due: c.due, lastReview: c.lastReview }, Number(grade) as Grade);
  db.update(schema.flashcards).set(next).where(eq(schema.flashcards.id, id)).run();
  return Response.json(next);
}
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await req.json();
  getDb().update(schema.flashcards).set({ front: b.front, back: b.back }).where(eq(schema.flashcards.id, id)).run();
  return Response.json({ ok: true });
}
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  getDb().delete(schema.flashcards).where(eq(schema.flashcards.id, id)).run();
  return Response.json({ ok: true });
}
