import { photo } from "@/lib/room-service";

/** Product and material photos. Customers see them too, so the random address is the only key. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const row = await photo((await params).id);
  if (!row) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(row.data), { headers: { "Content-Type": row.contentType, "Cache-Control": "public, max-age=31536000, immutable" } });
}
