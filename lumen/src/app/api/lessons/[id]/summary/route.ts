import { generateStudyGuide } from "@/server/study";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    return Response.json(await generateStudyGuide(id));
  } catch (e: any) {
    return Response.json({ error: String(e?.message ?? e) }, { status: 502 });
  }
}
