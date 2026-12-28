"use client";

import { useState, useTransition } from "react";
import { logMessage } from "@/app/actions/sales";
import { Button, Card, Select, Textarea, cx } from "@/components/ui";
import { useSay } from "@/components/say";
import { LANGS, fill, messageInfo, type Lang, type LinkKind, type MessageKey, type Texts } from "@/lib/messages";

type Props = {
  leadId: string; next: MessageKey; keys: MessageKey[]; texts: Texts; phone: string | null; email: string | null; subject: string;
  paths: Partial<Record<LinkKind, string>>; values: { client: string; me: string; studio: string; project: Record<Lang, string> }; when: Record<Lang, string> | null;
};
/** The message that fits the moment, ready to send from the person's own WhatsApp or email. What was sent is kept on the lead. */
export function MessageCard({ leadId, next, keys, texts, phone, email, subject, paths, values, when }: Props) {
  const say = useSay();
  const [key, setKey] = useState(next);
  const [lang, setLang] = useState<Lang>("en");
  const [typed, setTyped] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, start] = useTransition();
  const link = messageInfo(key).link;
  const path = link && paths[link];
  // The page is drawn on the server first, where its own address isn't known.
  const text = typed ?? fill(texts[key][lang], { ...values, project: values.project[lang], when: when?.[lang], link: path ? "{link}" : null });
  const send = (by: "whatsapp" | "email" | "copy") => {
    const full = text.replaceAll("{link}", path ? window.location.origin + path : "").trim();
    if (!full) return setNote(say("Write a message first"));
    if (by === "copy") return void navigator.clipboard.writeText(full).then(() => setNote(say("Copied")), () => setNote(say("Couldn't copy. Select the text instead.")));
    if (by === "whatsapp") window.open(`https://wa.me/${phone}?text=${encodeURIComponent(full)}`, "_blank", "noopener");
    else window.location.href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(full)}`;
    start(async () => {
      const r = await logMessage(leadId, by, full).catch(() => ({ error: "Not kept on the lead: no connection." }));
      setNote(r && "error" in r ? say(r.error!) : say("Kept on the lead"));
      setTyped(null);
    });
  };
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight">{say("Send a message")}</h2>
        <div role="group" aria-label={say("Language")} className="flex rounded-full bg-neutral-100 p-1 text-sm font-medium">
          {(Object.keys(LANGS) as Lang[]).map((l) => <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => { setLang(l); setTyped(null); }} className={cx("press rounded-full px-3.5 py-1.5", l === lang && "bg-white shadow-sm")}>{LANGS[l]}</button>)}
        </div>
      </div>
      <Select aria-label={say("Message")} value={key} onChange={(e) => { setKey(e.target.value as MessageKey); setTyped(null); }}>
        {keys.map((k) => <option key={k} value={k}>{k === next ? say("{message} (fits now)", { message: say(messageInfo(k).label) }) : say(messageInfo(k).label)}</option>)}
      </Select>
      <Textarea aria-label={say("Text")} className="mt-3" rows={5} maxLength={2500} dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} value={text} onChange={(e) => setTyped(e.target.value)} />
      {path && text.includes("{link}") && <p className="mt-2 text-sm text-neutral-600">{say("{mark} becomes their private link when you send it.", { mark: "{link}" })}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {phone && <Button type="button" disabled={busy} onClick={() => send("whatsapp")}>{say("Open in WhatsApp")}</Button>}
        {email && <Button type="button" variant={phone ? "secondary" : "primary"} disabled={busy} onClick={() => send("email")}>{say("Open in email")}</Button>}
        <Button type="button" variant={phone || email ? "ghost" : "primary"} onClick={() => send("copy")}>{say("Copy")}</Button>
        <span role="status" className="text-sm text-neutral-600">{note}</span>
      </div>
    </Card>
  );
}
