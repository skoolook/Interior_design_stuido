"use client";

import { askedFor } from "@/app/actions/stock";
import { useSay } from "@/components/say";
import { useSaving } from "@/components/use-saving";
import { Alert } from "@/components/ui";
import { waNumber } from "@/lib/uae";

const pill = "press inline-flex min-h-11 items-center rounded-full px-5 text-sm font-medium";
/** The message for one supplier. WhatsApp opens with the words in it, and the store remembers that they were asked. */
export function AskCard({ ids, phone, message, asked }: { ids: string[]; phone: string | null; message: string; asked: boolean }) {
  const t = useSay();
  const [state, , pending, send] = useSaving(async () => { const fd = new FormData(); ids.forEach((i) => fd.append("id", i)); return askedFor(undefined, fd); });
  return (
    <div>
      <p dir="ltr" className="whitespace-pre-wrap break-words rounded-2xl bg-neutral-100 p-4 text-sm">{message}</p>
      <form action={send} className="mt-3 flex flex-wrap items-center gap-2">
        {phone && <button type="submit" disabled={pending} onClick={() => window.open(`https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(message)}`, "_blank", "noopener")} className={`${pill} ${asked ? "border border-neutral-300 bg-white" : "bg-neutral-900 text-white"}`}>{t(asked ? "Ask again" : "Send on WhatsApp")}</button>}
        {!asked && <button type="submit" disabled={pending} className={`${pill} text-neutral-700`}>{t("I asked another way")}</button>}
      </form>
      {state?.error && <div className="mt-3"><Alert kind="error">{t(state.error)}</Alert></div>}
    </div>
  );
}
