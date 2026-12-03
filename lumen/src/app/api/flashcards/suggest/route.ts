import { cardFromSelection } from "@/server/study";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  const b = await req.json();
  try {
    return Response.json(await cardFromSelection({ description: String(b.description ?? ""), image: b.image, topic: b.topic }));
  } catch (e: any) {
    return Response.json({ error: String(e?.message ?? e) }, { status: 502 });
  }
}
