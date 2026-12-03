import { desc, eq, inArray } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb, schema } from "@/server/db";
import { guessSubject } from "@/shared/subjects";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").toLowerCase();
  const subject = url.searchParams.get("subject");
  let rows = getDb().select({ id: schema.lessons.id, title: schema.lessons.title, subject: schema.lessons.subject, topic: schema.lessons.topic, status: schema.lessons.status, plan: schema.lessons.plan, completedSteps: schema.lessons.completedSteps, createdAt: schema.lessons.createdAt, updatedAt: schema.lessons.updatedAt, minutes: schema.lessons.minutes, thumbnail: schema.lessons.thumbnail }).from(schema.lessons).orderBy(desc(schema.lessons.updatedAt)).all();
  if (subject && subject !== "all") rows = rows.filter((r) => r.subject === subject);
  if (q) rows = rows.filter((r) => (r.title + " " + r.topic).toLowerCase().includes(q));
  return Response.json(rows);
}
export async function POST(req: Request) {
  const b = await req.json();
  const id = nanoid(10);
  const now = Date.now();
  const topic = String(b.topic ?? "");
  getDb().insert(schema.lessons).values({ id, title: String(b.title || topic.slice(0, 48) || "New lesson"), subject: b.subject || guessSubject(topic), topic, plan: Array.isArray(b.plan) ? b.plan : [], options: b.options ?? {}, status: "planned", createdAt: now, updatedAt: now }).run();
  const ids: string[] = Array.isArray(b.uploadIds) ? b.uploadIds : [];
  if (ids.length) getDb().update(schema.uploads).set({ lessonId: id }).where(inArray(schema.uploads.id, ids)).run();
  return Response.json({ id });
}
