"use client";

import { useEffect } from "react";
import { western } from "@/lib/digits";

/** In every field for a number or a phone, what is typed on an Arabic keyboard turns into 0 to 9 at once. */
export function Digits() {
  useEffect(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    const onInput = (e: Event) => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement) || !(el.type === "tel" || /^(numeric|decimal|tel)$/.test(el.inputMode))) return;
      const now = western(el.value);
      if (now === el.value) return;
      const at = el.selectionStart;
      // Past React's own setter, so a field that React fills still hears of the change.
      set.call(el, now);
      if (at != null) el.setSelectionRange(at, at);
    };
    document.addEventListener("input", onInput, true);
    return () => document.removeEventListener("input", onInput, true);
  }, []);
  return null;
}
