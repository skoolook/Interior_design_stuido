import { requirePermission } from "@/lib/auth";
import { shapeObj } from "@/lib/obj";
import { SHAPES } from "@/lib/shapes";
import { getProduct } from "@/lib/studio-data";

/** The product as a 3D file for design software. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { studio } = await requirePermission("view_catalogue");
  const p = (await getProduct(studio.id, (await params).id))?.product;
  if (!p?.shape || !(p.shape in SHAPES) || !p.widthMm || !p.depthMm || !p.heightMm) return new Response("Not found", { status: 404 });
  return new Response(shapeObj(p.name, p.shape, p.widthMm, p.depthMm, p.heightMm), {
    headers: { "Content-Type": "model/obj", "Content-Disposition": `attachment; filename="${p.code.replace(/[^\w.-]/g, "-")}.obj"`, "Cache-Control": "private, no-store" },
  });
}
