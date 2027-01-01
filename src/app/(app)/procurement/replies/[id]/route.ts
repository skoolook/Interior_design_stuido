import { requireStudio } from "@/lib/auth";
import { can } from "@/lib/roles";
import { replyFile } from "@/lib/supply-service";

/** A quotation a supplier sent on WhatsApp. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStudio();
  const file = can(ctx.role, "manage_procurement") ? await replyFile(ctx.studio.id, (await params).id) : null;
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: {
      // The type was worked out from the content, and nosniff is set site-wide.
      "Content-Type": file.type,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
