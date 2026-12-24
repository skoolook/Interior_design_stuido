"use client";

import { useEffect, useRef, useState } from "react";
import { saveSiteAnswers } from "@/app/actions/survey";
import { Alert, cx } from "@/components/ui";
import { lostSignal } from "@/components/use-saving";
import { siteAsk, wantsPhoto, type SiteAsk } from "@/lib/survey";
import { PhotoSlot } from "./photo-slot";

/** The questions about the building. Each tap is saved at once, or as soon as there is signal. */
export function SiteAnswers({ leadId, asks, saved, photos, locked }: { leadId: string; asks: SiteAsk[]; saved: Record<string, string>; photos: Record<string, string>; locked: boolean }) {
  const [mine, setMine] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const unsent = useRef<Record<string, string>>({});
  const busy = useRef(false);
  const answers = { ...saved, ...mine };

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
        } catch (e) {
          if (!lostSignal(e)) throw e;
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
      {error && <Alert kind="error">{error}</Alert>}
      {offline && <Alert kind="error">No signal. Keep this page open, and your answers are saved when it returns.</Alert>}
      {asks.map((k) => {
        const a = siteAsk(k);
        return (
          <fieldset key={k} disabled={locked} className="rounded-3xl border border-black/5 bg-white p-5 shadow-card">
            <legend className="float-left w-full font-semibold">{a.label}</legend>
            <p className="clear-both text-sm text-neutral-600">{a.why}</p>
            {a.options && (
              <div className="mt-3 flex flex-wrap gap-2">
                {Object.entries(a.options).map(([v, label]) => (
                  <label key={v} className={cx("press cursor-pointer rounded-full border px-4 py-2.5 text-sm focus-within:ring-2 focus-within:ring-neutral-900 focus-within:ring-offset-2", answers[k] === v ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white")}>
                    <input type="radio" name={k} value={v} checked={answers[k] === v} className="sr-only" onChange={() => { setMine((m) => ({ ...m, [k]: v })); unsent.current[k] = v; void send(); }} />
                    {label}
                  </label>
                ))}
              </div>
            )}
            {a.photo && (!a.options || answers[k]) && wantsPhoto(k, answers) && <div className="mt-4 max-w-xs"><PhotoSlot leadId={leadId} roomId={null} slot={k} label={a.photo} photoId={photos[k] ?? null} locked={locked} /></div>}
          </fieldset>
        );
      })}
    </div>
  );
}
