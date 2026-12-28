import { takeNews } from "@/lib/supply-service";
import { readNews, rightWord, signedRight } from "@/lib/whatsapp";

/** WhatsApp checks once that this address is ours. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  return q.get("hub.mode") === "subscribe" && rightWord(q.get("hub.verify_token")) ? new Response(q.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } }) : new Response(null, { status: 403 });
}
/** Suppliers' answers, and whether messages arrived. */
export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > 1_000_000) return new Response(null, { status: 413 });
  const raw = await request.text();
  if (raw.length > 1_000_000 || !signedRight(raw, request.headers.get("x-hub-signature-256"))) return new Response(null, { status: 403 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return new Response(null, { status: 400 }); }
  await takeNews(readNews(body));
  return new Response(null, { status: 200 });
}
