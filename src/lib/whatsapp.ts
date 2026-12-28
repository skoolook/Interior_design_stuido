import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * WhatsApp's Cloud API. Without it, every message opens in the person's own WhatsApp, ready to send.
 *
 * One number belongs to one studio, named in WHATSAPP_STUDIO_ID: anybody can open a studio here, and
 * nobody else may write from that number. Meta wants the first message, and any message more than a day
 * after the supplier last wrote, to use a form it has approved: WHATSAPP_TEMPLATE, with four blanks for
 * the name, the studio, the question and the link.
 */
const env = () => ({ token: process.env.WHATSAPP_TOKEN, phone: process.env.WHATSAPP_PHONE_ID, studio: process.env.WHATSAPP_STUDIO_ID, form: process.env.WHATSAPP_TEMPLATE, base: process.env.WHATSAPP_API_URL ?? "https://graph.facebook.com/v23.0" });
export const whatsappReady = (studioId: string) => { const e = env(); return !!e.token && !!e.phone && !!e.form && e.studio === studioId; };
export const whatsappStudio = () => env().studio ?? null;

const flat = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 900) || "-";
export type WaMessage = { to: string; lang: "en" | "ar"; /** Set when the supplier wrote in the last day: then plain words are allowed. */ text: string | null; blanks: [contact: string, studio: string, core: string, url: string] };
export async function sendWhatsApp(m: WaMessage): Promise<{ ok: true; id: string } | { ok: false; why: string }> {
  const e = env();
  try {
    const res = await fetch(`${e.base}/${e.phone}/messages`, {
      method: "POST", signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${e.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: m.to, ...(m.text ? { type: "text", text: { body: m.text } } : { type: "template", template: { name: e.form, language: { code: m.lang }, components: [{ type: "body", parameters: m.blanks.map((b) => ({ type: "text", text: flat(b) })) }] } }) }),
    });
    const body = (await res.json().catch(() => null)) as { messages?: { id?: string }[]; error?: { code?: number } } | null;
    const id = body?.messages?.[0]?.id;
    if (res.ok && id) return { ok: true, id };
    console.error("WhatsApp refused a message:", res.status, body?.error?.code ?? "");
    return { ok: false, why: "WhatsApp refused it. Send it from your own phone." };
  } catch (err) {
    console.error("WhatsApp failed:", err instanceof Error ? err.message : err);
    // It may have gone out all the same, so it is never sent again by itself.
    return { ok: false, why: "WhatsApp didn't answer. Check whether it arrived before you send it again." };
  }
}

/** Is this really from WhatsApp? */
export function signedRight(raw: string, header: string | null) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !header) return false;
  const a = Buffer.from(header), b = Buffer.from(`sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`);
  return a.length === b.length && timingSafeEqual(a, b);
}
export const rightWord = (word: string | null) => { const v = process.env.WHATSAPP_VERIFY_TOKEN; return !!v && !!word && v.length === word.length && timingSafeEqual(Buffer.from(v), Buffer.from(word)); };

export type WaNews = { replies: { id: string; from: string; text: string }[]; news: { id: string; status: "read" | "failed" }[] };
/** What came in: answers, and whether messages were read or failed. Anything else is left out. */
export function readNews(body: unknown): WaNews {
  const out: WaNews = { replies: [], news: [] };
  type Value = { metadata?: { phone_number_id?: string }; messages?: { id?: string; from?: string; type?: string; text?: { body?: string }; button?: { text?: string } }[]; statuses?: { id?: string; status?: string }[] };
  for (const e of (body as { entry?: { changes?: { value?: Value }[] }[] })?.entry ?? []) for (const { value: v } of e?.changes ?? []) {
    if (!v || v.metadata?.phone_number_id !== process.env.WHATSAPP_PHONE_ID) continue;
    for (const m of v.messages ?? []) if (m.id && m.from) out.replies.push({ id: m.id, from: m.from, text: (m.text?.body ?? m.button?.text ?? `(${m.type ?? "message"})`).slice(0, 2000) });
    for (const s of v.statuses ?? []) if (s.id && (s.status === "read" || s.status === "failed")) out.news.push({ id: s.id, status: s.status });
  }
  return out;
}
