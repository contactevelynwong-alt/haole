import { eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
export const dynamic = "force-dynamic";
export async function GET() {
  const p = getDb().select().from(schema.profile).where(eq(schema.profile.id, 1)).get();
  return Response.json(p);
}
export async function PUT(req: Request) {
  const body = await req.json();
  const db = getDb();
  const cur = db.select().from(schema.profile).where(eq(schema.profile.id, 1)).get()!;
  const patch: Partial<typeof schema.profile.$inferInsert> = {};
  if (typeof body.name === "string") patch.name = body.name.slice(0, 60);
  if (typeof body.grade === "string") patch.grade = body.grade;
  if (typeof body.style === "string") patch.style = body.style;
  if (typeof body.learnerNotes === "string") patch.learnerNotes = body.learnerNotes.slice(0, 1500);
  if (body.settings && typeof body.settings === "object") patch.settings = { ...(cur.settings as object), ...body.settings };
  db.update(schema.profile).set(patch).where(eq(schema.profile.id, 1)).run();
  return Response.json(db.select().from(schema.profile).where(eq(schema.profile.id, 1)).get());
}
