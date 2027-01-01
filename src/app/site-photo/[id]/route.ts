import { getSession } from "@/lib/session";
import { sitePhoto } from "@/lib/site-service";

/** `k` is the client's own link. Without it, only the team sees the photo. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const token = new URL(req.url).searchParams.get("k");
  const userId = token ? null : (await getSession()).userId;
  const p = token || userId ? await sitePhoto((await params).id, token ? { token } : { userId: userId! }) : null;
  if (!p) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(p.data), { headers: { "Content-Type": p.contentType, "Cache-Control": "private, max-age=3600" } });
}
