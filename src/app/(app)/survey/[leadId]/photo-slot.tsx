"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { sendSurveyPhoto } from "@/app/actions/survey";
import { useKept, useMe } from "@/components/me";
import { useSay } from "@/components/say";
import { cx } from "@/components/ui";
import { lostSignal } from "@/components/use-saving";
import { KEPT_EVENT, dropKept, keep } from "@/lib/kept";
import { shrink } from "@/lib/shrink";

/**
 * One thing to photograph. The picture is sent as soon as it is taken. Without
 * signal it is kept on the phone and goes by itself when the connection returns,
 * also if this page was closed in the meantime.
 */
export function PhotoSlot({ leadId, roomId, slot, label, of, photoId, locked }: { leadId: string; roomId: string | null; slot: string; label: string; /** Which room, or the building. */ of: string; photoId: string | null; locked: boolean }) {
  const t = useSay();
  const [preview, setPreview] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "waiting" | "failed">("idle");
  const [error, setError] = useState("");
  const waiting = useRef<File | null>(null);

  const me = useMe();
  const same = `${leadId}:${roomId ?? ""}:${slot}`;
  const kept = useKept("photo", same);

  const send = useCallback(async () => {
    const file = waiting.current;
    if (!file) return;
    setState("sending");
    const fd = new FormData();
    fd.set("leadId", leadId);
    fd.set("roomId", roomId ?? "");
    fd.set("slot", slot);
    fd.set("photo", file);
    const id = crypto.randomUUID(), at = Date.now();
    fd.set("sendId", id);
    // On the phone first, so a page that is closed while it sends loses nothing.
    const safe = !!me && (await keep({ id, kind: "photo", userId: me, same, label: t("The photo “{what}” of {of}", { what: label, of }), at, fields: [...fd.entries()] }).then(() => true, () => false));
    const arrived = () => (safe ? dropKept(id).catch(() => {}) : undefined);
    try {
      const r = await sendSurveyPhoto(fd);
      await arrived();
      if (waiting.current !== file) return; // A newer picture is on its way.
      if (r.error) {
        setError(r.error);
        return setState("failed");
      }
      waiting.current = null;
      setState("idle");
      if (kept) dispatchEvent(new Event(KEPT_EVENT));
    } catch (e) {
      if (!lostSignal(e)) throw e;
      if (waiting.current !== file) return;
      // This phone keeps nothing, so the page has to stay open.
      if (!safe) return setState("waiting");
      waiting.current = null;
      setState("idle");
      dispatchEvent(new Event(KEPT_EVENT));
    }
  }, [leadId, roomId, slot, me, same, label, of, kept, t]);

  useEffect(() => {
    if (state !== "waiting") return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("online", send);
    window.addEventListener("beforeunload", stay);
    // "Online" isn't always announced when a weak signal gets better.
    const again = setInterval(() => navigator.onLine && void send(), 15_000);
    return () => {
      window.removeEventListener("online", send);
      window.removeEventListener("beforeunload", stay);
      clearInterval(again);
    };
  }, [state, send]);

  const shown = preview ?? (photoId && `/survey-photo/${photoId}`);
  const file = !preview && kept?.fields.find(([n]) => n === "photo")?.[1];
  const seen = shown || file instanceof File;
  const says = state === "sending" ? t("Sending…") : state === "waiting" ? t("Waiting for signal") : state === "failed" ? t(error) : kept ? (kept.error ? t(kept.error) : t("Kept on this phone")) : seen ? (locked ? "" : t("Take it again")) : t("Take the photo");
  return (
    <label className={cx("group relative flex aspect-[4/3] flex-col justify-end overflow-hidden rounded-2xl text-sm", seen ? "bg-neutral-900 text-white" : "border-2 border-dashed border-neutral-400 bg-white", !locked && "press cursor-pointer focus-within:ring-2 focus-within:ring-neutral-900 focus-within:ring-offset-2")}>
      {/* eslint-disable-next-line @next/next/no-img-element -- private photos, straight from our own route */}
      {file instanceof File ? <img ref={(el) => { if (!el) return; const url = URL.createObjectURL(file); el.src = url; return () => URL.revokeObjectURL(url); }} alt="" className="absolute inset-0 h-full w-full object-cover" /> : shown && <img src={shown} alt="" className="absolute inset-0 h-full w-full object-cover" />}
      <span className={cx("relative p-3", seen && "bg-gradient-to-t from-black/85 to-black/40")}>
        <span className="block font-medium">{label}</span>
        {says && <span role="status" className={cx("block text-xs", seen ? "text-white" : state === "failed" ? "text-red-700" : "text-neutral-600")}>{says}</span>}
      </span>
      {!locked && (
        <input
          type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" data-slot={slot}
          onChange={async (e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (!file) return;
            setState("sending");
            const small = await shrink(file, 1280, 0.7);
            waiting.current = small;
            setPreview((old) => {
              if (old) URL.revokeObjectURL(old);
              return URL.createObjectURL(small);
            });
            await send();
          }}
        />
      )}
    </label>
  );
}
