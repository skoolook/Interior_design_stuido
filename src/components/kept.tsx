"use client";

import { useRouter } from "next/navigation";
import { startTransition, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { recordReceipt } from "@/app/actions/procurement";
import { addSnag, saveReport, snagAction } from "@/app/actions/site";
import { saveSiteAnswers, saveSurveyRoom, sendSurveyPhoto } from "@/app/actions/survey";
import type { FormState } from "@/app/actions/auth";
import { KEPT_EVENT, dropKept, formOf, keep, listKept, type Kept, type KeptKind } from "@/lib/kept";
import { Me, Rows } from "./me";
import { useSay } from "./say";
import { lostSignal } from "./use-saving";

const SEND: Record<KeptKind, (s: FormState, fd: FormData) => Promise<FormState>> = {
  report: saveReport, snag: addSnag, fixed: snagAction, room: saveSurveyRoom, receipt: recordReceipt,
  photo: (_, fd) => sendSurveyPhoto(fd),
  answer: (_, fd) => saveSiteAnswers(String(fd.get("leadId")), { [String(fd.get("ask"))]: String(fd.get("answer")) }),
};

/** Sends what was written without a signal, as soon as there is one, and says so. */
export function KeptForms({ userId, children }: { userId: string; children: ReactNode }) {
  const router = useRouter();
  const say = useSay();
  const [rows, setRows] = useState<Kept[]>([]);
  const [said, setSaid] = useState(0);
  const busy = useRef(false);
  const again = useRef(false);

  const go = useCallback(async () => {
    if (busy.current) { again.current = true; return; }
    busy.current = true;
    let sent = 0;
    // Something put aside while this was running gets its own turn.
    do {
      again.current = false;
      try {
        const list = await listKept(userId);
        startTransition(() => setRows(list));
        for (const k of list.filter((x) => !x.error)) {
          if (!navigator.onLine) break;
          try {
            const r = await SEND[k.kind](undefined, formOf(k, Date.now()));
            if (r?.error) await keep({ ...k, error: r.error });
            else { await dropKept(k.id); sent++; }
          } catch (e) {
            // No signal yet: all of it stays where it is. Any other trouble with one must not hold up the rest.
            if (lostSignal(e)) break;
            console.warn("Not sent yet");
          }
        }
      } catch {
        // This browser keeps nothing.
      }
    } while (again.current);
    busy.current = false;
    const left = await listKept(userId).catch(() => []);
    startTransition(() => { setRows(left); if (sent) { setSaid(sent); router.refresh(); } });
  }, [userId, router]);

  useEffect(() => {
    if (!("indexedDB" in window)) return;
    const wake = () => void go();
    wake();
    addEventListener("online", wake);
    addEventListener(KEPT_EVENT, wake);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => { removeEventListener("online", wake); removeEventListener(KEPT_EVENT, wake); };
  }, [go]);
  const waiting = rows.filter((r) => !r.error).length;
  useEffect(() => {
    if (!waiting) return;
    // "Online" can mean a signal too weak to use, so it keeps trying.
    const t = setInterval(() => void go(), 20_000);
    return () => clearInterval(t);
  }, [waiting, go]);
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(0), 6_000);
    return () => clearTimeout(t);
  }, [said]);

  const stuck = rows.filter((r) => r.error);
  return (
    <Me.Provider value={userId}>
      {(rows.length > 0 || said > 0) && <div role="status" className="mb-6 rounded-3xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950">
        {said > 0 && <p className="font-medium">{said === 1 ? say("Sent what you wrote without a signal") : say("Sent {n} things you wrote without a signal", { n: said })}</p>}
        {waiting > 0 && <p>{say("Kept on this phone. It will be sent when the signal is back:")} <span className="font-medium">{waiting === 1 ? rows.find((r) => !r.error)!.label : say("{n} things", { n: waiting })}</span></p>}
        {stuck.map((r) => (
          <div key={r.id} className="mt-2 first:mt-0">
            <p className="font-medium">{r.label}. {say("Couldn't be saved:")} {say(r.error!)}</p>
            <p className="mt-1 whitespace-pre-wrap">{r.fields.filter(([n, v]) => ["done", "heldUp", "place", "title"].includes(n) && v).map(([, v]) => String(v)).concat(r.text ?? []).join("\n")}</p>
            <p className="mt-2 flex gap-4">
              <button type="button" className="font-medium underline" onClick={async () => { await keep({ ...r, error: undefined }); void go(); }}>{say("Try again")}</button>
              <button type="button" className="font-medium underline" onClick={async () => { if (confirm(say("Throw away what you wrote, with its photos?"))) { await dropKept(r.id); void go(); } }}>{say("Throw away")}</button>
            </p>
          </div>
        ))}
      </div>}
      <Rows.Provider value={rows}>{children}</Rows.Provider>
    </Me.Provider>
  );
}
