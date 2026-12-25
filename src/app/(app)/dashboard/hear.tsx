"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { pushKey, quietHere, ringHere } from "@/app/actions/assistant";

const never = () => () => {};
const pill = "press rounded-full px-5 py-2.5 text-sm font-medium disabled:opacity-60";

/** Reads the day out in the browser's own voice. */
export function Hear({ text }: { text: string }) {
  const able = useSyncExternalStore(never, () => "speechSynthesis" in window, () => false);
  const [on, setOn] = useState(false);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);
  if (!able) return null;
  const go = () => {
    window.speechSynthesis.cancel();
    if (on) return setOn(false);
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-GB"; u.rate = 1.04;
    u.onend = u.onerror = () => setOn(false);
    window.speechSynthesis.speak(u);
    setOn(true);
  };
  return <button type="button" onClick={go} aria-pressed={on} className="press rounded-full border border-[color-mix(in_srgb,var(--ink)_35%,transparent)] px-6 py-3 text-sm font-medium">{on ? "Stop" : "Hear my day"}</button>;
}

const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const send = (s: PushSubscription) => { const j = s.toJSON(); return ringHere({ endpoint: j.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth }); };
/** Reminders on this phone or computer, also when Fitwise is closed. */
export function RingHere() {
  const [state, setState] = useState<"?" | "off" | "on" | "no" | "home">("?");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let gone = false;
    const set = (s: typeof state) => !gone && setState(s);
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
        // An iPhone only lets apps on the home screen ring.
        return set(/iPhone|iPad/.test(navigator.userAgent) ? "home" : "no");
      const s = await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription();
      if (!s || Notification.permission !== "granted") return set("off");
      set((await send(s)).error ? "off" : "on");
    })().catch(() => set("no"));
    return () => { gone = true; };
  }, []);
  const flip = async () => {
    setBusy(true); setError("");
    try {
      if (state === "on") {
        await (await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription())?.unsubscribe();
        await quietHere();
        setState("off");
      } else if ((await Notification.requestPermission()) !== "granted") setError("Allow notifications for this site in your browser, then try again.");
      else {
        await navigator.serviceWorker.register("/sw.js");
        const reg = await navigator.serviceWorker.ready;
        const r = await send((await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(await pushKey()) })));
        if (r.error) setError(r.error); else setState("on");
      }
    } catch {
      setError("Your browser couldn't switch reminders on. Try again, or use another browser.");
    }
    setBusy(false);
  };
  if (state === "?" || state === "no") return null;
  if (state === "home") return <p className="self-center text-sm text-neutral-600">For reminders on this phone, add Fitwise to your home screen first: Share, then Add to Home Screen.</p>;
  return (
    <>
      <button type="button" onClick={flip} disabled={busy} aria-pressed={state === "on"} className={`${pill} border border-neutral-300 bg-white hover:bg-neutral-50`}>{state === "on" ? "This device rings: switch off" : "Ring on this device"}</button>
      {error && <p role="alert" className="basis-full text-sm text-red-700">{error}</p>}
    </>
  );
}
