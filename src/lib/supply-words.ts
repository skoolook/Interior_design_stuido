/** The words for suppliers, in English and Arabic, and reading what they answer. No database, so it can be unit-tested. */
import type { PoProgress, SupplyKind } from "@/db/schema";
import { western } from "./digits";
import { addDays, dayText, isDay } from "./procurement";
import { tongueOf } from "./say";

export type Words = { studio: string; contact: string | null; number: string; what: string; day: string | null; days?: number | null; collect?: boolean; n: number; url: string };
const arDay = tongueOf("ar", null).day;
/** One message: who writes, what is asked, and the page where one tap answers it. */
export function wordsFor(kind: SupplyKind, lang: "en" | "ar", w: Words): string {
  return lang === "ar" ? arabic(kind, w) : english(kind, w);
}
/** The middle of it alone, for WhatsApp's own form of a first message. */
export const coreOf = (kind: SupplyKind, lang: "en" | "ar", w: Words) => (lang === "ar" ? AR : EN)[kind](w, lang === "ar" ? arDay(w.day) : dayText(w.day));

const EN: Record<SupplyKind, (w: Words, day: string) => string> = {
  price: (w, d) => (w.n ? `We are still waiting for your price for ${w.what} (${w.number}). We decide on ${d}.` : `Please send us your price for ${w.what} (${w.number}) by ${d}.`),
  better: (w) => `Thank you for your quote ${w.number}. We would like to order from you.${w.what ? ` Can you do a better price on ${w.what}?` : ""}${w.days ? ` Can you give us ${w.days} days to pay?` : ""}`,
  confirm: (w, d) => (w.n ? `Did you get our order ${w.number}? Please confirm it and the date.` : `Here is our order ${w.number}. Please confirm it${w.day ? `, ${w.collect ? "ready" : "delivered"} by ${d}` : " and give us a date"}.`),
  advance: (w) => `Please send us your bill for the advance on order ${w.number}, so we can pay it and you can start.`,
  halfway: (w, d) => `How far is order ${w.number}? ${w.day ? `Is ${d} still right?` : "When will it be ready?"}`,
  ready: (w, d) => `Order ${w.number} is due on ${d}. Is everything ready and packed?`,
  driver: (w, d) => `The site has a gate. For order ${w.number} on ${d} we need the driver's name, mobile and number plate.`,
  tomorrow: (w, d) => (w.collect ? `Our driver collects order ${w.number} on ${d}. Is it packed and ready to load?` : `Order ${w.number} is due on site on ${d}. Is it coming, and at what time?`),
  late: (w, d) => `Order ${w.number} was due on ${d} and the site is waiting. Which day does it come?`,
};
const english = (kind: SupplyKind, w: Words) => `Hello${w.contact ? ` ${w.contact}` : ""}, this is ${w.studio}. ${EN[kind](w, dayText(w.day))}\n${w.url}`;
const AR: typeof EN = {
  price: (w, d) => (w.n ? `ما زلنا ننتظر سعركم لـ ${w.what} (${w.number}). نتخذ القرار في ${d}.` : `نرجو إرسال سعركم لـ ${w.what} (${w.number}) قبل ${d}.`),
  better: (w) => `شكراً على عرضكم ${w.number}. نرغب في الشراء منكم.${w.what ? ` هل يمكنكم تقديم سعر أفضل على ${w.what}؟` : ""}${w.days ? ` وهل يمكن أن تكون مهلة الدفع ${w.days} يوماً؟` : ""}`,
  confirm: (w, d) => (w.n ? `هل وصلكم أمر الشراء ${w.number}؟ نرجو تأكيده وتأكيد الموعد.` : `هذا أمر الشراء ${w.number}. نرجو تأكيده${w.day ? `، على أن يكون ${w.collect ? "جاهزاً" : "مُسلَّماً"} في ${d}` : " وتحديد الموعد"}.`),
  advance: (w) => `نرجو إرسال فاتورة الدفعة المقدمة لأمر الشراء ${w.number} لنسددها وتبدؤوا العمل.`,
  halfway: (w, d) => `إلى أين وصل العمل في أمر الشراء ${w.number}؟ ${w.day ? `هل ما زال موعد ${d} صحيحاً؟` : "متى يكون جاهزاً؟"}`,
  ready: (w, d) => `موعد أمر الشراء ${w.number} هو ${d}. هل كل شيء جاهز ومغلّف؟`,
  driver: (w, d) => `للموقع بوابة. لأمر الشراء ${w.number} في ${d} نحتاج اسم السائق ورقم هاتفه ورقم اللوحة.`,
  tomorrow: (w, d) => (w.collect ? `يستلم سائقنا أمر الشراء ${w.number} في ${d}. هل هو مغلّف وجاهز للتحميل؟` : `موعد وصول أمر الشراء ${w.number} إلى الموقع هو ${d}. هل سيصل، وفي أي ساعة؟`),
  late: (w, d) => `كان موعد أمر الشراء ${w.number} في ${d} والموقع ينتظر. في أي يوم سيصل؟`,
};
const arabic = (kind: SupplyKind, w: Words) => `مرحباً${w.contact ? ` ${w.contact}` : ""}، معكم ${w.studio}. ${AR[kind](w, arDay(w.day))}\n${w.url}`;

// What they write back -----------------------------------------------------------------------------------------

export type Read = { day: string | null; progress: PoProgress | null; yes: boolean; no: boolean; /** They ask something, so a person has to answer. */ asks: boolean };
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const AR_MONTHS = ["يناير", "فبراير", "مارس", "ابريل", "مايو", "يونيو", "يوليو", "اغسطس", "سبتمبر", "اكتوبر", "نوفمبر", "ديسمبر"];
const WEEK: [RegExp, number][] = [[/\bsun(day)?\b|الاحد/, 0], [/\bmon(day)?\b|الاثنين|الاتنين/, 1], [/\btue(s|sday)?\b|الثلاثاء/, 2], [/\bwed(nesday)?\b|الاربعاء/, 3], [/\bthu(r|rs|rsday)?\b|الخميس/, 4], [/\bfri(day)?\b|الجمعه|الجمعة/, 5], [/\bsat(urday)?\b|السبت/, 6]];
const NUMBERS: Record<string, number> = { one: 1, a: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10 };

/** "Will deliver on 4/1", "inshallah Sunday", "3 more days", "بكرة". The day comes before the month here. */
export function readDate(text: string, now: string): string | null {
  const v = western(text).toLowerCase().replace(/[أإآ]/g, "ا").replace(/\s+/g, " ");
  const year = Number(now.slice(0, 4));
  const near = (d: number, m: number, y?: number) => {
    const make = (yy: number) => `${yy}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const day = make(y ? (y < 100 ? 2000 + y : y) : year);
    if (!isDay(day)) return null;
    // Without a year, a day that is long gone is next year's.
    return !y && day < addDays(now, -30) ? make(year + 1) : day;
  };
  const iso = v.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);
  if (iso) return isDay(iso[0]) ? iso[0] : null;
  const month = (w: string) => { const e = MONTHS.indexOf(w.slice(0, 3)); return e >= 0 ? e : AR_MONTHS.indexOf(w); };
  const names = `(?:${MONTHS.join("|")})[a-z]*|${AR_MONTHS.join("|")}`;
  const named = v.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ?(${names})(?: (20\\d\\d))?`)) ;
  if (named) return near(Number(named[1]), month(named[2]) + 1, named[3] ? Number(named[3]) : undefined);
  const turned = v.match(new RegExp(`\\b(${names}) (\\d{1,2})(?:st|nd|rd|th)?\\b`));
  if (turned) return near(Number(turned[2]), month(turned[1]) + 1);
  const short = v.match(/(?<![\d.,])(\d{1,2})(?:[/-](\d{1,2})(?:[/-](\d{2,4}))?|\.(\d{1,2})\.(\d{2,4}))(?![\d%])/);
  // "2.5" is a size. With dots it takes a year to be a day.
  const [m, y] = [Number(short?.[2] ?? short?.[4]), short?.[3] ?? short?.[5]];
  if (short && m <= 12 && Number(short[1]) >= 1) return near(Number(short[1]), m, y ? Number(y) : undefined);
  if (/day after tomorrow|بعد (بكره|بكرة|غد)/.test(v)) return addDays(now, 2);
  if (/\btomorrow\b|\btmrw?\b|\btmw\b|بكره|بكرة|غدا/.test(v)) return addDays(now, 1);
  const span = v.match(/\b(\d{1,2}|one|two|three|four|five|six|seven|ten|a)(?: ?(?:to|-) ?(\d{1,2}))? (?:more )?(?:working )?(days?|weeks?)\b/) ?? v.match(/(\d{1,2})()\s*(ايام|يوم|اسابيع|اسبوع)/);
  // "Three days ago" and "three days late" are no promise.
  if (span && !/\b(ago|late|delay(ed)? by)\b/.test(v.slice(span.index! + span[0].length, span.index! + span[0].length + 8))) return addDays(now, (Number(span[2]) || Number(span[1]) || NUMBERS[span[1]]) * (/week|اساب|اسبوع/.test(span[3]) ? 7 : 1));
  if (/next week|الاسبوع القادم/.test(v)) return null;
  for (const [re, d] of WEEK) if (re.test(v)) return addDays(now, (d - new Date(`${now}T00:00:00Z`).getUTCDay() + 7) % 7 || 7);
  if (/\btoday\b|\btonight\b|اليوم/.test(v)) return now;
  return null;
}

export function readReply(text: string, now: string): Read {
  const v = western(text).toLowerCase().replace(/[أإآ]/g, "ا").replace(/\s+/g, " ").trim();
  const no = /\b(no|not|can'?t|cannot|won'?t|unable|sorry|out of stock|unavailable|delay(ed)?|late)\b|(^| )(لا|ليس|غير|لم|لن|للاسف|تاخير|متاخر)( |$)/.test(v);
  const day = readDate(text, now);
  const progress: PoProgress | null = no ? null
    : /\b(on the way|out for delivery|driver (left|is coming)|dispatched|loaded)\b|في الطريق|خرج السائق/.test(v) ? "out_for_delivery"
    : /\bshipped\b|تم الشحن/.test(v) ? "shipped"
    : /\b(customs|clearance)\b|الجمارك/.test(v) ? "customs"
    // "Will be ready on Sunday" is a promise, not a fact.
    : /(\b(is|all|are|everything|its|it's|goods|material|materials) (is |are )?(now |already )?|^)ready\b(?! (on|by|in|for|at|from|after)\b)|جاهز/.test(v) && !/will be ready/.test(v) ? "ready"
    : /\b(in production|started|producing|under process|in process|working on|cutting|fabricat\w+)\b|قيد (التصنيع|التنفيذ)|بدانا/.test(v) ? "in_production" : null;
  const yes = !no && /\b(yes|ok|okay|confirm(ed)?|sure|agreed?|done|noted|will (deliver|come|send|be))\b|(^| )(نعم|تمام|مؤكد|اكيد|موافق|حاضر|ان شاء الله)/.test(v);
  return { day, progress, yes, no, asks: /[?؟]/.test(v) };
}
/** Anything safe to use without a second look? A date or a step, without a "no" or a question around it. */
export const isPlain = (r: Read) => !r.no && !r.asks && (!!r.day || !!r.progress || r.yes);
