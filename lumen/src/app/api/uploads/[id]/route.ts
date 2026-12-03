import fs from "node:fs";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = getDb().select().from(schema.uploads).where(eq(schema.uploads.id, id)).get();
  if (!u || !fs.existsSync(u.path)) return new Response("Not found", { status: 404 });
  return new Response(fs.readFileSync(u.path), { headers: { "content-type": u.mime, "cache-control": "private, max-age=3600" } });
}
