import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
export const dynamic = "force-dynamic";
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const lesson = db.select().from(schema.lessons).where(eq(schema.lessons.id, id)).get();
  if (!lesson) return Response.json({ error: "not found" }, { status: 404 });
  const guide = db.select().from(schema.studyGuides).where(eq(schema.studyGuides.lessonId, id)).get();
  const flashcards = db.select().from(schema.flashcards).where(eq(schema.flashcards.lessonId, id)).all();
  const quizzes = db.select().from(schema.quizAttempts).where(eq(schema.quizAttempts.lessonId, id)).orderBy(desc(schema.quizAttempts.createdAt)).all();
  const messages = db.select().from(schema.messages).where(eq(schema.messages.lessonId, id)).orderBy(schema.messages.id).all();
  // Include deleted objects too: replay shows them appearing and disappearing.
  const objects = db.select().from(schema.boardObjects).where(eq(schema.boardObjects.lessonId, id)).orderBy(schema.boardObjects.createdAt).all();
  const uploads = db.select({ id: schema.uploads.id, filename: schema.uploads.filename, mime: schema.uploads.mime }).from(schema.uploads).where(eq(schema.uploads.lessonId, id)).all();
  return Response.json({ lesson, guide: guide?.content ?? null, flashcards, quizzes, messages, objects, uploads });
}
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await req.json();
  const patch: any = { updatedAt: Date.now() };
  for (const k of ["title", "subject", "plan", "options", "status", "currentStep"]) if (b[k] !== undefined) patch[k] = b[k];
  getDb().update(schema.lessons).set(patch).where(eq(schema.lessons.id, id)).run();
  return Response.json({ ok: true });
}
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  for (const t of [schema.messages, schema.boardObjects, schema.boardSnapshots, schema.flashcards, schema.quizAttempts] as const) db.delete(t).where(eq((t as any).lessonId, id)).run();
  db.delete(schema.studyGuides).where(eq(schema.studyGuides.lessonId, id)).run();
  db.delete(schema.lessons).where(eq(schema.lessons.id, id)).run();
  return Response.json({ ok: true });
}
