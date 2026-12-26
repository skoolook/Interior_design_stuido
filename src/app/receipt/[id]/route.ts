import { receiptOf } from "@/lib/expense-service";
import { getSession } from "@/lib/session";

/** The photo of a receipt: for the person who paid, and for those who approve and pay back. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ userId }, { id }] = await Promise.all([getSession(), params]);
  const r = userId && /^[0-9a-f-]{36}$/.test(id) ? await receiptOf(userId, id) : null;
  if (!r) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(r.data), { headers: { "Content-Type": r.type, "Content-Disposition": "inline", "Cache-Control": "private, no-store" } });
}
