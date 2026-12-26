"use client";

import { useEffect, useRef, useState } from "react";
import { saveSiteAnswers } from "@/app/actions/survey";
import { useSay } from "@/components/say";
import { Alert, cx } from "@/components/ui";
import { lostSignal } from "@/components/use-saving";
import { useAllKept, useMe } from "@/components/me";
import { KEPT_EVENT, dropSame, keep } from "@/lib/kept";
import { siteAsk, wantsPhoto, type SiteAsk } from "@/lib/survey";
import { PhotoSlot } from "./photo-slot";

/** The questions about the building. Each tap is saved at once, or as soon as there is signal. */
export function SiteAnswers({ leadId, asks, saved, photos, locked }: { leadId: string; asks: SiteAsk[]; saved: Record<string, string>; photos: Record<string, string>; locked: boolean }) {
  const t = useSay();
  const [mine, setMine] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const unsent = useRef<Record<string, string>>({});
  const busy = useRef(false);
  const me = useMe();
  const kept = useAllKept("answer").filter((k) => k.same.startsWith(`${leadId}:`));
  const answers = { ...saved, ...Object.fromEntries(kept.map((k) => [k.same.slice(leadId.length + 1), String(k.fields.find(([n]) => n === "answer")?.[1])])), ...mine };
  /** One by one on this phone, so a closed page loses none. */
  async function aside(now: Record<string, string>) {
    if (!me) return false;
    try {
      for (const [k, v] of Object.entries(now)) await keep({ id: crypto.randomUUID(), kind: "answer", userId: me, same: `${leadId}:${k}`, label: t("The answer to “{what}”", { what: t(siteAsk(k as SiteAsk).label) }), at: Date.now(), fields: [["leadId", leadId], ["ask", k], ["answer", v]], text: t(siteAsk(k as SiteAsk).options?.[v] ?? "") || undefined });
      dispatchEvent(new Event(KEPT_EVENT));
      return true;
    } catch {
      return false;
    }
  }

  async function send() {
    if (busy.current) return;
    busy.current = true;
    try {
      while (Object.keys(unsent.current).length) {
        const now = unsent.current;
        unsent.current = {};
        try {
          const r = await saveSiteAnswers(leadId, now);
          setError(r.error ?? "");
          setOffline(false);
          if (me) for (const k of Object.keys(now)) await dropSame(me, "answer", `${leadId}:${k}`).catch(() => {});
        } catch (e) {
          if (!lostSignal(e)) throw e;
          if (await aside(now)) continue;
          unsent.current = { ...now, ...unsent.current };
          setOffline(true);
          return;
        }
      }
    } finally {
      busy.current = false;
    }
  }
  const latest = useRef(send);
  useEffect(() => {
    latest.current = send;
  });
  useEffect(() => {
    if (!offline) return;
    const go = () => void latest.current();
    window.addEventListener("online", go);
    const again = setInterval(() => navigator.onLine && go(), 15_000);
    return () => {
      window.removeEventListener("online", go);
      clearInterval(again);
    };
  }, [offline]);

  return (
    <div className="space-y-4">
      {kept.length > 0 && <p role="status" className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-950">{t("No signal. Your answers are kept on this phone and will be sent by themselves.")}</p>}
      {error && <Alert kind="error">{t(error)}</Alert>}
      {offline && <Alert kind="error">{t("No signal. Keep this page open, and your answers are saved when it returns.")}</Alert>}
      {asks.map((k) => {
        const a = siteAsk(k);
        return (
          <fieldset key={k} disabled={locked} className="rounded-3xl border border-black/5 bg-white p-5 shadow-card">
            <legend className="float-start w-full font-semibold">{t(a.label)}</legend>
            <p className="clear-both text-sm text-neutral-600">{t(a.why)}</p>
            {a.options && (
              <div className="mt-3 flex flex-wrap gap-2">
                {Object.entries(a.options).map(([v, label]) => (
                  <label key={v} className={cx("press cursor-pointer rounded-full border px-4 py-2.5 text-sm focus-within:ring-2 focus-within:ring-neutral-900 focus-within:ring-offset-2", answers[k] === v ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white")}>
                    <input type="radio" name={k} value={v} checked={answers[k] === v} className="sr-only" onChange={() => { setMine((m) => ({ ...m, [k]: v })); unsent.current[k] = v; void send(); }} />
                    {t(label)}
                  </label>
                ))}
              </div>
            )}
            {a.photo && (!a.options || answers[k]) && wantsPhoto(k, answers) && <div className="mt-4 max-w-xs"><PhotoSlot leadId={leadId} roomId={null} slot={k} label={t(a.photo)} of={t("the building")} photoId={photos[k] ?? null} locked={locked} /></div>}
          </fieldset>
        );
      })}
    </div>
  );
}
