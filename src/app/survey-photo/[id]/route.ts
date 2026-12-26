import { getSession } from "@/lib/session";
import { surveyPhoto } from "@/lib/survey-service";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await getSession();
  const p = userId ? await surveyPhoto((await params).id, userId) : null;
  if (!p) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(p.data), { headers: { "Content-Type": p.contentType, "Cache-Control": "private, max-age=3600" } });
}
