"use client";

import { createContext, useContext } from "react";
import type { Kept, KeptKind } from "@/lib/kept";

/** Who is signed in, for forms that can be kept on the phone. */
export const Me = createContext<string | null>(null);
export const useMe = () => useContext(Me);
/** What waits on this phone for a signal. */
export const Rows = createContext<Kept[]>([]);
export const useKept = (kind: KeptKind, same: string) => useContext(Rows).find((k) => k.kind === kind && k.same === same);
export const useAllKept = (kind: KeptKind) => useContext(Rows).filter((k) => k.kind === kind);

/** Tells people that the same thing already waits here, so they don't enter it twice. */
export function KeptNote({ kind, same, children }: { kind: KeptKind; same: string; children: React.ReactNode }) {
  return useKept(kind, same) ? <p role="status" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-950">{children}</p> : null;
}
