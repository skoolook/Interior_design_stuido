"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { setLanguage } from "@/app/actions/language";
import { ENGLISH, sayWith, tongueOf, type Dictionary, type Say, type Tongue } from "@/lib/say";

const Words = createContext<Say>(sayWith(null));
export const useSay = () => useContext(Words);
const Speaks = createContext<Tongue>(ENGLISH);
/** The same with days, quantities and the rest. */
export const useTongue = () => useContext(Speaks);
const Arabic = createContext(false);
export const useArabic = () => useContext(Arabic);
/** The words for parts that run on the phone. Null is English. */
export function SayIn({ words, children }: { words: Dictionary | null; children: ReactNode }) {
  const say = useMemo(() => sayWith(words), [words]);
  const speaks = useMemo(() => (words ? tongueOf("ar", words) : ENGLISH), [words]);
  return <Speaks.Provider value={speaks}><Arabic.Provider value={!!words}><Words.Provider value={say}>{children}</Words.Provider></Arabic.Provider></Speaks.Provider>;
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
