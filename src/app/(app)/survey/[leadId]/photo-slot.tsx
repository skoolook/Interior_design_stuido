"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { sendSurveyPhoto } from "@/app/actions/survey";
import { cx } from "@/components/ui";
import { lostSignal } from "@/components/use-saving";
import { shrink } from "@/lib/shrink";

/**
 * One thing to photograph. The picture is sent as soon as it is taken. Without
 * signal it waits here and goes by itself when the connection returns.
 */
export function PhotoSlot({ leadId, roomId, slot, label, photoId, locked }: { leadId: string; roomId: string | null; slot: string; label: string; photoId: string | null; locked: boolean }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "waiting" | "failed">("idle");
  const [error, setError] = useState("");
  const waiting = useRef<File | null>(null);

  const send = useCallback(async () => {
    const file = waiting.current;
    if (!file) return;
    setState("sending");
    const fd = new FormData();
    fd.set("leadId", leadId);
    fd.set("roomId", roomId ?? "");
    fd.set("slot", slot);
    fd.set("photo", file);
    try {
      const r = await sendSurveyPhoto(fd);
      if (waiting.current !== file) return; // A newer picture is on its way.
      if (r.error) {
        setError(r.error);
        return setState("failed");
      }
      waiting.current = null;
      setState("idle");
    } catch (e) {
      if (!lostSignal(e)) throw e;
      setState("waiting");
    }
  }, [leadId, roomId, slot]);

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
  const says = state === "sending" ? "Sending…" : state === "waiting" ? "Waiting for signal" : state === "failed" ? error : shown ? (locked ? "" : "Take it again") : "Take the photo";
  return (
    <label className={cx("group relative flex aspect-[4/3] flex-col justify-end overflow-hidden rounded-2xl text-sm", shown ? "bg-neutral-900 text-white" : "border-2 border-dashed border-neutral-400 bg-white", !locked && "press cursor-pointer focus-within:ring-2 focus-within:ring-neutral-900 focus-within:ring-offset-2")}>
      {/* eslint-disable-next-line @next/next/no-img-element -- private photos, straight from our own route */}
      {shown && <img src={shown} alt="" className="absolute inset-0 h-full w-full object-cover" />}
      <span className={cx("relative p-3", shown && "bg-gradient-to-t from-black/85 to-black/40")}>
        <span className="block font-medium">{label}</span>
        {says && <span role="status" className={cx("block text-xs", shown ? "text-white" : state === "failed" ? "text-red-700" : "text-neutral-600")}>{says}</span>}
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
