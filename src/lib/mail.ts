import "server-only";

/**
 * Email with files. Without a mail account the app hands out a ready message to open in any mail
 * program. With MAIL_API_KEY and MAIL_FROM set, it sends by itself.
 */
export type MailFile = { name: string; type: string; data: Uint8Array };
export type Mail = { to: string; replyTo: string | null; from: string; subject: string; text: string; files: MailFile[] };

export const mailReady = () => !!process.env.MAIL_API_KEY && !!process.env.MAIL_FROM;

const b64 = (d: Uint8Array | string) => Buffer.from(d as Uint8Array).toString("base64");
const fold = (s: string) => s.replace(/.{76}(?=.)/g, "$&\r\n");
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
/** Header text in any language, in pieces of at most 75 characters. */
const word = (s: string) => {
  const v = oneLine(s);
  if (/^[\x20-\x7e]*$/.test(v)) return v;
  const parts: string[] = [];
  let part = "";
  for (const ch of v) { if (Buffer.byteLength(part + ch) > 45) { parts.push(part); part = ""; } part += ch; }
  return [...parts, part].map((p) => `=?UTF-8?B?${b64(p)}?=`).join("\r\n ");
};
/** A message that opens as a draft, with everything attached. Outlook, Apple Mail and Thunderbird read it. */
export function draftOf(m: Omit<Mail, "from">): Buffer {
  const mark = `fitwise-${b64(crypto.getRandomValues(new Uint8Array(12))).replace(/[^\w]/g, "")}`;
  const part = (head: string[], body: string) => [`--${mark}`, ...head, "", body].join("\r\n");
  return Buffer.from([
    `To: ${oneLine(m.to)}`, `Subject: ${word(m.subject)}`, "X-Unsent: 1", "MIME-Version: 1.0", `Content-Type: multipart/mixed; boundary="${mark}"`, "",
    part(["Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64"], fold(b64(m.text.replace(/\r?\n/g, "\r\n")))),
    ...m.files.map((f) => part([`Content-Type: ${f.type}`, "Content-Transfer-Encoding: base64", `Content-Disposition: attachment; filename="${f.name.replace(/[^\x20-\x7e]|["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`], fold(b64(f.data)))),
    `--${mark}--`, "",
  ].join("\r\n"));
}

/** `key` makes a second try harmless. */
export async function sendMail(m: Mail, key: string): Promise<{ ok: true } | { ok: false; why: string }> {
  if (!mailReady()) return { ok: false, why: "No mail account is connected" };
  try {
    const address = process.env.MAIL_FROM!;
    const res = await fetch(process.env.MAIL_API_URL ?? "https://api.resend.com/emails", {
      method: "POST", signal: AbortSignal.timeout(30_000),
      headers: { Authorization: `Bearer ${process.env.MAIL_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify({ from: `${oneLine(m.from).replace(/[<>",;:\\]/g, " ")} <${address}>`, to: [m.to], ...(m.replyTo ? { reply_to: m.replyTo } : {}), subject: oneLine(m.subject), text: m.text, attachments: m.files.map((f) => ({ filename: f.name, content: b64(f.data) })) }),
    });
    if (res.ok) return { ok: true };
    console.error("Mail was refused:", res.status);
    return { ok: false, why: "The mail service refused it. Send it from your own mail instead." };
  } catch (e) {
    console.error("Mail failed:", e instanceof Error ? e.message : e);
    return { ok: false, why: "The mail service didn't answer. Try again, or send it from your own mail." };
  }
}
