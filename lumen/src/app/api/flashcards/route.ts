import { asc, lte } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb, schema } from "@/server/db";
import { newCard } from "@/shared/fsrs";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const due = new URL(req.url).searchParams.has("due");
  const db = getDb();
  const rows = due ? db.select().from(schema.flashcards).where(lte(schema.flashcards.due, Date.now() + 60_000)).orderBy(asc(schema.flashcards.due)).all() : db.select().from(schema.flashcards).orderBy(asc(schema.flashcards.due)).all();
  return Response.json(rows);
}
export async function POST(req: Request) {
  const b = await req.json();
  const cards: { front: string; back: string }[] = Array.isArray(b.cards) ? b.cards : [{ front: b.front, back: b.back }];
  const ids = [];
  for (const c of cards) {
    if (!c.front || !c.back) continue;
    const id = nanoid(10);
    const n = newCard();
    getDb().insert(schema.flashcards).values({ id, lessonId: b.lessonId ?? null, subject: b.subject ?? "other", front: String(c.front), back: String(c.back), due: n.due, createdAt: Date.now() }).run();
    ids.push(id);
  }
  return Response.json({ ids });
}
