/** Staff screens in English or Arabic. English sentences are the keys, so a screen without a translation still reads well. */
import { dayText } from "./procurement";

export type Lang = "en" | "ar";
export type Dictionary = Record<string, string>;
export type Say = (english: string, put?: Record<string, string | number>) => string;

/** Keeps an English name in its place inside an Arabic sentence. */
const alone = (v: string | number) => `\u2068${v}\u2069`;

export const sayWith = (words: Dictionary | null): Say => (english, put) => {
  const text = (words && Object.hasOwn(words, english) && words[english]) || english;
  return put ? text.replace(/\{(\w+)\}/g, (_, k: string) => (words ? alone(put[k] ?? "") : String(put[k] ?? ""))) : text;
};

const AR_DAY = new Intl.DateTimeFormat("ar-AE-u-nu-latn-ca-gregory", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Everything a page needs to speak one language. */
export function tongueOf(lang: Lang, words: Dictionary | null) {
  return {
    lang,
    t: sayWith(words),
    day: (d: string | null | undefined) => (lang === "ar" && d ? AR_DAY.format(new Date(`${d}T00:00:00Z`)) : dayText(d)),
    /** Short facts in one line, each kept whole. */
    list: (parts: unknown[]) => parts.filter(Boolean).map((p) => (lang === "ar" ? alone(String(p)) : String(p))).join(" · "),
    /** For the element around the page. */
    around: lang === "ar" ? ({ lang: "ar", dir: "rtl" } as const) : {},
    back: lang === "ar" ? "→" : "←",
  };
}
export type Tongue = ReturnType<typeof tongueOf>;
export const ENGLISH = tongueOf("en", null);
