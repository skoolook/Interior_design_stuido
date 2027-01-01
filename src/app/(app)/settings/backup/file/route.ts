import { Readable } from "node:stream";
import { requireStudio } from "@/lib/auth";
import { backupStream } from "@/lib/backup-service";
import { today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError } from "@/lib/procurement-service";
import { can } from "@/lib/roles";

export async function GET() {
  const ctx = await requireStudio();
  if (!can(ctx.role, "manage_settings")) return new Response("Not found", { status: 404 });
  try {
    const name = ctx.studio.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "studio";
    return new Response(Readable.toWeb(backupStream(actorOf(ctx))) as ReadableStream, {
      headers: { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${name}-${today()}.fitwise"`, "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    if (err instanceof ProcurementError) return new Response(err.message, { status: 429 });
    throw err;
  }
}
