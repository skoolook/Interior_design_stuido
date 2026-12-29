"use client";

import { type ReactNode } from "react";
import { ARABIC } from "@/lib/arabic";
import { SayWith } from "./say";

/** Its own file, because it carries every Arabic sentence. A phone fetches it once and keeps it, and nobody else fetches it at all. */
export default function InArabic({ children }: { children: ReactNode }) {
  return <SayWith words={ARABIC}>{children}</SayWith>;
}
