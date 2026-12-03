import { defineTerm } from "@/server/study";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  const b = await req.json();
  try {
    return Response.json({ definition: await defineTerm(String(b.term).slice(0, 80), b.context) });
  } catch (e: any) {
    return Response.json({ error: String(e?.message ?? e) }, { status: 502 });
  }
}
