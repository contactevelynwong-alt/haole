import { checkClaude } from "@/server/claude";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const force = new URL(req.url).searchParams.has("force");
  const h = await checkClaude(force);
  return Response.json(h);
}
