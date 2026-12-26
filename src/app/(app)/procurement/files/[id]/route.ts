import { fileKindEnum } from "@/db/schema";
import { requireStudio } from "@/lib/auth";
import { SITE_FILE_KINDS } from "@/lib/files";
import { getFile } from "@/lib/procurement-data";
import { can } from "@/lib/roles";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStudio();
  const kinds = can(ctx.role, "view_costs") ? fileKindEnum.enumValues : SITE_FILE_KINDS;
  const file = can(ctx.role, "view_procurement") ? await getFile(ctx.studio.id, (await params).id, kinds) : null;
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: {
      // The type was worked out from the content on upload, and nosniff is set site-wide.
      "Content-Type": file.contentType,
      "Content-Length": String(file.size),
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
