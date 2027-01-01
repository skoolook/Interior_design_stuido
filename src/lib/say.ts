/** Staff screens in English or Arabic. English sentences are the keys, so a screen without a translation still reads well. */
import { spokenTime } from "./assistant";
import { timeAgo } from "./leads";
import { dayText, qtyText } from "./procurement";

export type Lang = "en" | "ar";
export type Dictionary = Record<string, string>;
export type Say = (english: string, put?: Record<string, string | number>) => string;

/** Keeps an English name in its place inside an Arabic sentence, and an amount on one line. */
export const alone = (v: string | number) => `\u2068${String(v).replace(/\b(AED) (?=\d)/g, "$1\u00a0")}\u2069`;

export const sayWith = (words: Dictionary | null): Say => (english, put) => {
  const text = (words && Object.hasOwn(words, english) && words[english]) || english;
  return put ? text.replace(/\{(\w+)\}(%?)/g, (_, k: string, pct: string) => (words ? alone(`${put[k] ?? ""}${pct}`) : `${put[k] ?? ""}${pct}`)) : text;
};

/** A name the app gave, such as "Meeting room 2". One that somebody typed stays as it is. */
export const named = (t: Say, name: string) => { const [, base, n] = /^(.*?)( \d+)?$/.exec(name)!; return t(name) !== name ? t(name) : t(base) !== base ? `${t(base)}${n ?? ""}` : name; };

const AR_DAY = new Intl.DateTimeFormat("ar-AE-u-nu-latn-ca-gregory", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** With the day of the week, such as "Sunday 27 December". */
const LONG = { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" } as const;
const LONG_EN = new Intl.DateTimeFormat("en-GB", LONG), LONG_AR = new Intl.DateTimeFormat("ar-AE-u-nu-latn-ca-gregory", LONG);

const MONTHS = { en: new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }), ar: new Intl.DateTimeFormat("ar-AE-u-nu-latn-ca-gregory", { month: "long", year: "numeric", timeZone: "UTC" }) };
const AR_AGO = new Intl.RelativeTimeFormat("ar-AE-u-nu-latn");
export function agoAr(d: Date, now = new Date()) {
  const m = Math.round((now.getTime() - d.getTime()) / 60_000), h = Math.round(m / 60), days = Math.round(h / 24);
  return m < 1 ? "الآن" : m < 60 ? AR_AGO.format(-m, "minute") : h < 24 ? AR_AGO.format(-h, "hour") : days < 30 ? AR_AGO.format(-days, "day") : AR_DAY.format(d);
}

/** "sheets" is the same unit as "sheet". */
export const unitIn = (words: Dictionary | null, unit: string) => words?.[[unit, unit.replace(/s$/, ""), unit.replace(/es$/, "")].find((u) => Object.hasOwn(words, u)) ?? ""] ?? unit;

/** Everything a page needs to speak one language. */
export function tongueOf(lang: Lang, words: Dictionary | null) {
  return {
    lang,
    t: sayWith(words),
    day: (d: string | null | undefined) => (lang === "ar" && d ? AR_DAY.format(new Date(`${d}T00:00:00Z`)) : dayText(d)),
    longDay: (d: string) => (lang === "ar" ? LONG_AR : LONG_EN).format(new Date(`${d}T00:00:00Z`)),
    /** A month, from "2026-12". */
    month: (m: string) => MONTHS[lang].format(new Date(`${m.slice(0, 7)}-15T00:00:00Z`)),
    /** Short facts in one line, each kept whole. */
    list: (parts: unknown[]) => parts.filter(Boolean).map((p) => (lang === "ar" ? alone(String(p)) : String(p))).join(" · "),
    /** An hour, such as "16:00". */
    hour: (clock: string) => (lang === "ar" ? clock : spokenTime(clock)),
    /** How long ago. */
    ago: (d: Date) => (lang === "ar" ? agoAr(d) : timeAgo(d)),
    /** A quantity with its unit. A unit somebody made up stays as typed. */
    qty: (n: number, unit?: string) => (lang === "ar" ? [qtyText(n), unit && unitIn(words, unit)].filter(Boolean).join(" ") : qtyText(n, unit)),
    /** A unit on its own. */
    unit: (u: string) => unitIn(words, u),
    /** For the element around the page. */
    around: lang === "ar" ? ({ lang: "ar", dir: "rtl" } as const) : {},
    /** For a part inside it that is still in English. */
    still: lang === "ar" ? ({ lang: "en", dir: "ltr" } as const) : {},
    back: lang === "ar" ? "→" : "←",
  };
}
export type Tongue = ReturnType<typeof tongueOf>;
/** Inside a sentence: small letters in English, the translation in Arabic. */
export const lowIn = ({ lang, t }: Tongue, s: string) => (lang === "ar" ? t(s) : s.toLowerCase());
export const ENGLISH = tongueOf("en", null);
