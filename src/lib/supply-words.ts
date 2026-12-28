/** The words for suppliers, in English and Arabic, and reading what they answer. No database, so it can be unit-tested. */
import type { PoProgress, SupplyKind } from "@/db/schema";
import { western } from "./digits";
import { addDays, dayText, isDay } from "./procurement";
import { tongueOf } from "./say";
import { readSpec } from "./spec-check";

export type Words = { studio: string; contact: string | null; number: string; what: string; day: string | null; days?: number | null; collect?: boolean; n: number; url: string; /** The agreed pickup. */ pick?: { day: string; time: string; truck: string | null; from: string | null } | null; /** Where it goes, for the message with the place. */ place?: { address: string | null; contact: string | null; map: string | null } | null; /** Somebody's own words. */ body?: string | null };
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
  tomorrow: (w, d) => (w.collect ? `Our driver collects order ${w.number} on ${w.pick ? `${dayText(w.pick.day)} at ${w.pick.time}` : d}. Is it packed and ready to load?` : `Order ${w.number} is due on site on ${d}. Is it coming, and at what time?`),
  late: (w, d) => `Order ${w.number} was due on ${d} and the site is waiting. Which day does it come?`,
  pickup: (w) => `${w.n ? "The pickup has a new time. " : ""}Our driver collects order ${w.number} on ${dayText(w.pick?.day ?? null)} at ${w.pick?.time}${w.pick?.truck ? `, ${w.pick.truck}` : ""}. ${w.pick?.from ? `We come to ${w.pick.from}. ` : ""}Is that right, is it packed by then, and is somebody there to load it?`,
  place: (w) => `Order ${w.number} goes to ${w.place?.address ?? "the address on the order"}.${w.place?.contact ? ` On site: ${w.place.contact}.` : ""}${w.place?.map ? ` Map: ${w.place.map}` : ""}`,
  ask: (w) => `A client is choosing now. Do you have ${w.what}, and does your price stay? One tap on your page answers it.`,
  papers: (w) => `We are preparing the approval papers. Please add the papers for ${w.what} on your page. Every client who chooses your product then sees it is ready.`,
  list: (w) => (w.n ? "We still show your products from an older list. Is it right? One tap on your page keeps it, and you can add new ones and offers." : "Are your products and prices on our list still right? One tap on your page keeps them. You can add new products, special offers and certificates there too."),
  own: (w) => w.body ?? "",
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
  tomorrow: (w, d) => (w.collect ? `يستلم سائقنا أمر الشراء ${w.number} في ${w.pick ? `${arDay(w.pick.day)} الساعة ${w.pick.time}` : d}. هل هو مغلّف وجاهز للتحميل؟` : `موعد وصول أمر الشراء ${w.number} إلى الموقع هو ${d}. هل سيصل، وفي أي ساعة؟`),
  late: (w, d) => `كان موعد أمر الشراء ${w.number} في ${d} والموقع ينتظر. في أي يوم سيصل؟`,
  pickup: (w) => `${w.n ? "تغيّر موعد الاستلام. " : ""}يستلم سائقنا أمر الشراء ${w.number} في ${arDay(w.pick?.day ?? null)} الساعة ${w.pick?.time}${w.pick?.truck ? `، ${w.pick.truck}` : ""}. ${w.pick?.from ? `نأتي إلى ${w.pick.from}. ` : ""}هل هذا صحيح، وهل سيكون مغلّفاً، وهل يوجد من يساعد في التحميل؟`,
  place: (w) => `عنوان تسليم أمر الشراء ${w.number}: ${w.place?.address ?? "العنوان المذكور في الطلب"}.${w.place?.contact ? ` المسؤول في الموقع: ${w.place.contact}.` : ""}${w.place?.map ? ` الخريطة: ${w.place.map}` : ""}`,
  ask: (w) => `أحد العملاء يختار الآن. هل يتوفر لديكم ${w.what}، وهل يبقى السعر كما هو؟ يكفي الرد بلمسة واحدة على صفحتكم.`,
  papers: (w) => `نجهّز أوراق الاعتماد. نرجو إضافة أوراق ${w.what} على صفحتكم، ليرى كل عميل يختار منتجكم أنه جاهز.`,
  list: (w) => (w.n ? "ما زلنا نعرض منتجاتكم من قائمة قديمة. هل هي صحيحة؟ لمسة واحدة على صفحتكم تؤكدها، ويمكنكم إضافة منتجات وعروض جديدة." : "هل ما زالت منتجاتكم وأسعاركم في قائمتنا صحيحة؟ لمسة واحدة على صفحتكم تؤكدها، ويمكنكم أيضاً إضافة منتجات جديدة وعروض وشهادات."),
  own: (w) => w.body ?? "",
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
  const v = western(text).toLowerCase().replace(/[أإآ]/g, "ا").replace(/\s+/g, " ").trim()
    // "VAT not included" and "Sr. no" aren't a no.
    .replace(/\bvat (is )?(not incl\w*|extra)|\b(not|without) (incl\w* )?(of )?vat\b|\b(s\.?r?|sl|ref|item)\.? ?no\b/g, "");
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
export type ReadQuote = { rates: Record<string, number>; /** What they said about the goods themselves. */ notes: Record<string, string>; deliveryFils: number | null; leadTimeDays: number | null; paymentTerms: string | null; validUntil: string | null; /** Lines whose price nobody could tell. */ open: number; /** They say that VAT is in the price. */ vat: boolean };
const LITTLE = new Set(["the", "and", "for", "with", "per", "aed", "our", "price", "rate", "each", "from", "white", "black"]);
const wordsOf = (s: string) => [...new Set((s.toLowerCase().match(/[a-z\u0600-\u06ff]{3,}|\d+x\d+/g) ?? []).map((w) => w.replace(/(?<=..)s$/, "")).filter((w) => !LITTLE.has(w)))];
const MONEY = "aed|dhs?|dirhams?|درهم";
/** The one amount in a piece of text, or null when there is none or more than one it could be. */
function amountIn(part: string): number | null {
  const v = part.replace(/\d+(?:\.\d+)?\s*[x×*]\s*\d+(?:\.\d+)?(?:\s*[x×*]\s*\d+)?/g, " ");
  const num = "(\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)";
  const read = (re: RegExp) => [...new Set([...v.matchAll(re)].map((m) => Number(m[1].replace(/,/g, ""))).filter((n) => n > 0))];
  const sure = [...new Set([...read(new RegExp(`(?:${MONEY})\\.?\\s*${num}`, "g")), ...read(new RegExp(`(?<![\\d.,])${num}\\s*(?:/-)?\\s*(?:${MONEY})`, "g")), ...read(new RegExp(`(?<![\\d.,])${num}\\s*(?:/-|/\\s*[a-z]|per\\b)`, "g"))])];
  if (sure.length) return sure.length === 1 ? sure[0] : null;
  const bare = read(new RegExp(`(?<![\\d.,a-z])${num}(?![\\d.,]*\\d)(?!\\s*(?:%|mm|cm|m|kg|g|w|k|v|sqm|m2|sqft|sft|pcs|nos?|pieces?|sheets?|bags?|rolls?|boxe?s?|sets?|days?|weeks?|months?|يوم|ايام|متر|قطعة)\\b)`, "g"));
  return bare.length === 1 ? bare[0] : null;
}
/** "Porcelain tile 94/sqm, marble 860. Delivery 500, 2 weeks, 30 days credit". What isn't clear stays open for a person. */
export function readPrices(text: string, items: { id: string; name: string; unit: string }[], now: string): ReadQuote {
  const all = western(text).toLowerCase().replace(/[أإآ]/g, "ا");
  const whole = western(text).split(/\n|;|،|,(?!\d{3})|\.(?!\d)|\band\b/i).map((p) => p.replace(/^\s*\d{1,2}[.)]\s+/, "").trim()).filter(Boolean);
  const names = items.map((i) => ({ id: i.id, words: wordsOf(i.name) }));
  const out: ReadQuote = { rates: {}, notes: {}, deliveryFils: null, leadTimeDays: null, paymentTerms: null, validUntil: null, open: 0, vat: /(incl?\w*|with)\.? (?:5 ?% ?)?(?:of )?vat|شامل/.test(all) && !/(not|without) incl/.test(all) };
  const twice = new Set<string>();
  let last: string | null = null;
  const loose: number[] = [];
  for (const own of whole) {
    const p = own.toLowerCase().replace(/[أإآ]/g, "ا");
    const extra = /\b(delivery|transport|freight)\b|توصيل|نقل/.test(p);
    const days = p.match(/(\d{1,3})(?: ?(?:-|to) ?(\d{1,3}))? ?(days?|weeks?|يوم|ايام|اسابيع|اسبوع)/);
    if (/valid|ساري/.test(p)) { out.validUntil ??= readDate(p, now); continue; }
    if (/credit|pdc|advance|\bcash\b|\bcod\b|payment|نقد|دفع/.test(p)) { out.paymentTerms ??= p.slice(0, 120); continue; }
    if (days && !/warranty|guarantee|ضمان/.test(p)) { out.leadTimeDays ??= (Number(days[2]) || Number(days[1])) * (/week|اسا|اسبوع/.test(days[3]) ? 7 : 1); if (!amountIn(p.replace(days[0], " "))) continue; }
    const fils = amountIn(days ? p.replace(days[0], " ") : p), amount = fils == null ? null : Math.round(fils * 100);
    if (extra) { if (amount != null) out.deliveryFils ??= amount; continue; }
    if (/\b(total|vat|discount|sum)\b|المجموع|ضريب/.test(p) && !/incl|with/.test(p)) continue;
    const have = new Set(wordsOf(p)), score = names.map((n) => ({ id: n.id, s: n.words.filter((w) => have.has(w)).length / Math.max(1, n.words.length) })).sort((a, b) => b.s - a.s);
    const best = score[0]?.s > 0 && score[0].s > (score[1]?.s ?? 0) ? score[0].id : null;
    // The name on one line, its price on the next.
    if (best && amount == null) { last = best; continue; }
    const id: string | null = best ?? (score[0]?.s ? null : last);
    last = null;
    if (amount == null) continue;
    if (!id) { if (!score[0]?.s) loose.push(amount); continue; }
    if (out.rates[id] != null && out.rates[id] !== amount) twice.add(id);
    out.rates[id] = amount;
    if (Object.keys(readSpec(own)).length) out.notes[id] = own.slice(0, 300);
  }
  // Two prices for one thing: a person decides which.
  for (const id of twice) { delete out.rates[id]; delete out.notes[id]; }
  if (items.length === 1 && !Object.keys(out.rates).length && !twice.size && loose.length === 1) out.rates[items[0].id] = loose[0];
  out.open = items.length - Object.keys(out.rates).length;
  return out;
}

const VAGUE = /\b(check|update|later|maybe|might|probably|hopefully|try|trying|let (me|you)|see|wait|pending|if|but|leave|away|holiday|vacation|until|till|call|meeting|visit|around|expect\w*|partial\w*|half|part|some|only|balance|rest|other|another|cancel\w*)\b|ربما|يمكن|ممكن|ساتاكد|لاحقا|اذا|لكن|اجازه|اجازة|حتى|جزء|بعض|باقي|الغاء/;
/** So clear that it may be used without anybody looking: no doubt, no condition, not a part, and nothing long. */
export const isClear = (text: string, r: Read) => isPlain(r) && text.length <= 200 && !VAGUE.test(western(text).toLowerCase().replace(/[أإآ]/g, "ا"));
/** Anything safe to use without a second look? A date or a step, without a "no" or a question around it. */
export const isPlain = (r: Read) => !r.no && !r.asks && (!!r.day || !!r.progress || r.yes);
