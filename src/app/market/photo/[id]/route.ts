import { listingPhoto } from "@/lib/marketplace-service";

export async function GET(_: Request, { params }: RouteContext<"/market/photo/[id]">) {
  const row = await listingPhoto((await params).id);
  if (!row) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(row.data), { headers: { "Content-Type": row.contentType, "Cache-Control": "public, max-age=31536000, immutable" } });
}
