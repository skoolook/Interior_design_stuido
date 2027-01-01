import { requireStudio } from "@/lib/auth";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError } from "@/lib/procurement-service";
import { pack } from "@/lib/submittal-service";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = actorOf(await requireStudio());
  try {
    const f = await pack(actor, (await params).id);
    return new Response(new Uint8Array(f.data), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${f.name}"`, "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ProcurementError) return new Response("Not found", { status: 404 });
    throw e;
  }
}
