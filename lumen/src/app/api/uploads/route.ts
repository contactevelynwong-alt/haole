import { saveUpload } from "@/server/files";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  const form = await req.formData();
  const lessonId = (form.get("lessonId") as string) || null;
  const files = form.getAll("file").filter((f): f is File => typeof f !== "string");
  const out = [];
  for (const f of files) {
    if (f.size > 40 * 1024 * 1024) return Response.json({ error: `${f.name} is larger than 40 MB` }, { status: 413 });
    out.push(await saveUpload(f, lessonId));
  }
  return Response.json({ uploads: out });
}
