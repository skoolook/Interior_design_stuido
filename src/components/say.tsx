"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { setLanguage } from "@/app/actions/language";
import { sayWith, type Dictionary, type Say } from "@/lib/say";

const Words = createContext<Say>(sayWith(null));
export const useSay = () => useContext(Words);
/** The words for parts that run on the phone. Null is English. */
export function SayIn({ words, children }: { words: Dictionary | null; children: ReactNode }) {
  const say = useMemo(() => sayWith(words), [words]);
  return <Words.Provider value={say}>{children}</Words.Provider>;
}

/** Switches this phone to the other language. Written in that language, so its readers find it. */
export function LanguageButton({ arabic, className }: { arabic: boolean; className: string }) {
  return (
    <form action={setLanguage}>
      <input type="hidden" name="lang" value={arabic ? "en" : "ar"} />
      <button lang={arabic ? "en" : "ar"} className={className}>{arabic ? "English" : "العربية"}</button>
    </form>
  );
}
