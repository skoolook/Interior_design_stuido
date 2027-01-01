"use client";

import { useSyncExternalStore } from "react";
import { Field, Input } from "./ui";

const KEY = "fitwise:name";
const EVENT = "fitwise:name";
const read = () => { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } };
const listen = (go: () => void) => { addEventListener(EVENT, go); return () => removeEventListener(EVENT, go); };

/** The name a client signs with. Typed once, it is in every other box on this device, and can be changed in each. */
export function NameField({ label = "Your full name" }: { label?: string }) {
  const known = useSyncExternalStore(listen, read, () => "");
  return (
    <Field label={label}>
      {/* A new name makes new boxes, filled in. */}
      <Input key={known} name="name" required autoComplete="name" maxLength={200} defaultValue={known}
        onBlur={(e) => { const v = e.currentTarget.value.trim(); if (!v || v === known) return; try { localStorage.setItem(KEY, v); } catch { return; } dispatchEvent(new Event(EVENT)); }} />
    </Field>
  );
}
