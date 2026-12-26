import { requirePermission } from "@/lib/auth";
import { passDraft } from "@/lib/pass-service";
import { ProcurementError } from "@/lib/procurement-service";
import { actorOf } from "@/lib/procurement-data";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = actorOf(await requirePermission("manage_procurement"));
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  try {
    const f = await passDraft(actor, id);
    return new Response(new Uint8Array(f.data), { headers: { "Content-Type": "message/rfc822", "Content-Disposition": `attachment; filename="${f.name}"`, "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ProcurementError) return new Response("Not found", { status: 404 });
    throw e;
  }
}
