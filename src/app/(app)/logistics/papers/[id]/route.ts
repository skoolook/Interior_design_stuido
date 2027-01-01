import { requirePermission } from "@/lib/auth";
import { paperData } from "@/lib/pass-service";
import { actorOf } from "@/lib/procurement-data";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = actorOf(await requirePermission("manage_procurement"));
  const { id } = await params;
  const f = /^[0-9a-f-]{36}$/.test(id) ? await paperData(actor, id) : null;
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(f.data), { headers: { "Content-Type": f.contentType, "Cache-Control": "private, no-store", "Content-Disposition": "inline" } });
}
