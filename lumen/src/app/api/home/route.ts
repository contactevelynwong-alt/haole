import { desc, eq, lte } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
export const dynamic = "force-dynamic";
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export async function GET() {
  const db = getDb();
  const profile = db.select().from(schema.profile).where(eq(schema.profile.id, 1)).get();
  const lessons = db.select({ id: schema.lessons.id, title: schema.lessons.title, subject: schema.lessons.subject, plan: schema.lessons.plan, completedSteps: schema.lessons.completedSteps, status: schema.lessons.status, updatedAt: schema.lessons.updatedAt, thumbnail: schema.lessons.thumbnail, minutes: schema.lessons.minutes }).from(schema.lessons).orderBy(desc(schema.lessons.updatedAt)).limit(6).all();
  const due = db.select({ id: schema.flashcards.id }).from(schema.flashcards).where(lte(schema.flashcards.due, Date.now() + 60_000)).all().length;
  const log = db.select().from(schema.studyLog).all();
  const byDay = new Map(log.map((l) => [l.day, l.minutes]));
  let streak = 0;
  const d = new Date();
  if (!byDay.get(dayKey(d))) d.setDate(d.getDate() - 1); // today not studied yet doesn't break the streak
  while ((byDay.get(dayKey(d)) ?? 0) > 0.5) { streak++; d.setDate(d.getDate() - 1); }
  const week: { day: string; minutes: number }[] = [];
  for (let i = 6; i >= 0; i--) { const x = new Date(); x.setDate(x.getDate() - i); week.push({ day: dayKey(x), minutes: Math.round(byDay.get(dayKey(x)) ?? 0) }); }
  return Response.json({ profile, lessons, due, streak, week, weekMinutes: week.reduce((a, b) => a + b.minutes, 0) });
}
