/** The words of the client's proposal in English and Arabic. Item names stay as the studio typed them. No database. */
import type { ProjectType, leads } from "@/db/schema";
import { today as dubaiDay } from "./procurement";

type Scope = (typeof leads.$inferSelect)["scope"];
export type Lang = "en" | "ar";
export const isLang = (v: unknown): v is Lang => v === "en" || v === "ar";

const EN = {
  proposal: "Proposal", version: "version", validUntil: "Valid until", trn: "TRN", print: "Print or save as PDF", room3d: "See your room in 3D", other: "العربية",
  forClient: "Prepared for {name}", idea: "The design", included: "What's included", more: "Included", subtotal: "Subtotal", discount: "Discount", net: "Total before VAT", vat: "VAT", total: "Total",
  extras: "Would you like to add?", extrasHint: "Not in the total yet. Tick what you want, and the price changes at once.", add: "Add {name}", at: "at", soFar: "Your total",
  programme: "How long it takes", weeks: "About {n} weeks from your approval and the first payment.", week: "Week", payments: "How you pay", ofTotal: "of the total", excluded: "Not included", notes: "Good to know", terms: "Payment terms",
  talk: "Questions and comments", talkHint: "Ask anything here. {studio} answers on this page.", about: "About", whole: "The whole proposal", write: "Your question or comment", offer: "A price you have in mind, AED before VAT (optional)", withVat: "{total} with VAT", send: "Send", name: "Your name", fullName: "Your full name",
  offered: "Offered {price} before VAT", newPrice: "New price: {price} before VAT", agreed: "Agreed", refused: "Not possible", waiting: "Waiting for an answer", replaced: "Closed", you: "you",
  ready: "Ready to go ahead?", accept: "Approve for {total}", sure: "Approve this proposal for {total}?", agree: "By approving you agree to the work, prices and payment terms above.", notRight: "Not right for you?", why: "What would you change?", decline: "Decline",
  replacedNote: "A newer version of this proposal is ready.", openNew: "Open the new version", askNew: "This proposal has been replaced. Please ask {studio} for the latest version.", accepted: "Approved by {name} on {day}. Thank you.", declined: "This proposal was declined.", expired: "This proposal expired on {day}. Please ask {studio} for a new one.",
  thanksSent: "Sent. {studio} will answer here.",
};
type Key = keyof typeof EN;
const AR: Record<Key, string> = {
  proposal: "عرض السعر", version: "الإصدار", validUntil: "صالح حتى", trn: "الرقم الضريبي", print: "طباعة أو حفظ PDF", room3d: "شاهد غرفتك بتقنية ثلاثية الأبعاد", other: "English",
  forClient: "مُعدّ خصيصاً لـ {name}", idea: "التصميم", included: "ما يشمله العرض", more: "مشمول", subtotal: "المجموع الفرعي", discount: "الخصم", net: "الإجمالي قبل الضريبة", vat: "ضريبة القيمة المضافة", total: "الإجمالي",
  extras: "هل تودّ إضافة شيء؟", extrasHint: "غير محسوبة في الإجمالي. اختر ما تريد وسيتغير السعر مباشرة.", add: "إضافة {name}", at: "بسعر", soFar: "الإجمالي لديك",
  programme: "مدة التنفيذ", weeks: "حوالي {n} أسبوعاً من تاريخ موافقتكم والدفعة الأولى.", week: "الأسبوع", payments: "طريقة الدفع", ofTotal: "من الإجمالي", excluded: "غير مشمول", notes: "معلومات مفيدة", terms: "شروط الدفع",
  talk: "أسئلة وملاحظات", talkHint: "اكتبوا أي سؤال هنا، وسيرد عليكم فريق {studio} في هذه الصفحة.", about: "بخصوص", whole: "العرض بالكامل", write: "سؤالكم أو ملاحظتكم", offer: "السعر الذي ترونه مناسباً، بالدرهم قبل الضريبة (اختياري)", withVat: "{total} شاملاً الضريبة", send: "إرسال", name: "الاسم", fullName: "الاسم الكامل",
  offered: "السعر المقترح {price} قبل الضريبة", newPrice: "السعر الجديد: {price} قبل الضريبة", agreed: "تم الاتفاق", refused: "غير ممكن", waiting: "بانتظار الرد", replaced: "مغلق", you: "أنتم",
  ready: "هل أنتم مستعدون للبدء؟", accept: "الموافقة على {total}", sure: "هل توافقون على هذا العرض بقيمة {total}؟", agree: "بالموافقة فإنكم تقبلون الأعمال والأسعار وشروط الدفع المذكورة أعلاه.", notRight: "العرض غير مناسب؟", why: "ما الذي تودون تغييره؟", decline: "رفض العرض",
  replacedNote: "يتوفر إصدار أحدث من هذا العرض.", openNew: "فتح الإصدار الجديد", askNew: "تم استبدال هذا العرض. يرجى طلب أحدث إصدار من {studio}.", accepted: "تمت الموافقة من {name} بتاريخ {day}. شكراً لكم.", declined: "تم رفض هذا العرض.", expired: "انتهت صلاحية هذا العرض بتاريخ {day}. يرجى طلب عرض جديد من {studio}.",
  thanksSent: "تم الإرسال. سيرد عليكم فريق {studio} هنا.",
};
const WORDS: Record<Lang, Record<Key, string>> = { en: EN, ar: AR };
export type Words = (key: Key, put?: Record<string, string | number>) => string;
/** Isolated, so an English name inside an Arabic sentence keeps its place. */
const isolate = (lang: Lang, v: string | number) => (lang === "ar" ? `\u2068${v}\u2069` : String(v));
export const words = (lang: Lang): Words => (key, put = {}) => WORDS[lang][key].replace(/\{(\w+)\}/g, (_, k: string) => isolate(lang, put[k] ?? ""));

/** Western digits in both languages, as on UAE invoices. */
export const price = (lang: Lang, fils: number) => { const n = (fils / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return lang === "ar" ? `${n} درهم` : `AED ${n}`; };
export const day = (lang: Lang, d: string | Date) => new Intl.DateTimeFormat(lang === "ar" ? "ar-AE-u-nu-latn-ca-gregory" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${typeof d === "string" ? d : dubaiDay(d)}T00:00:00Z`));

const PROJECT: Record<Lang, Record<ProjectType, string>> = {
  en: { villa: "villa", apartment: "apartment", office: "office", retail: "shop", f_and_b: "restaurant", hospitality: "hotel", other: "space" },
  ar: { villa: "الفيلا", apartment: "الشقة", office: "المكتب", retail: "المتجر", f_and_b: "المطعم", hospitality: "الفندق", other: "المساحة" },
};
const SCOPE: Record<Lang, Record<Scope, string>> = {
  en: { full_fit_out: "design and full fit-out", renovation: "renovation", furniture: "furniture", joinery: "joinery", design_only: "design" },
  ar: { full_fit_out: "تصميم وتنفيذ متكامل", renovation: "تجديد", furniture: "تأثيث", joinery: "أعمال النجارة", design_only: "تصميم داخلي" },
};
/** The first words when the studio wrote none of its own. */
export const intro = (lang: Lang, a: { studio: string; client: string; project: ProjectType; scope: Scope }) =>
  lang === "ar"
    ? `${isolate(lang, a.client)}، شكراً لثقتكم. يسعدنا أن نقدم لكم عرضنا الخاص بـ${PROJECT.ar[a.project]}: ${SCOPE.ar[a.scope]}. ستجدون أدناه كل بند بسعره، والمدة، وطريقة الدفع.`
    : `Thank you for asking ${a.studio} about your ${PROJECT.en[a.project]}. This is our proposal for the ${SCOPE.en[a.scope]}: every item with its price, how long it takes, and how you pay.`;

/** What a fit-out price usually leaves out. The studio starts from this list and changes it. */
export const USUAL_EXCLUSIONS: Record<Lang, string> = {
  en: "Authority, landlord and approval fees\nChanges to the structure of the building\nWork on services outside the space\nAnything not listed above",
  ar: "رسوم الجهات الحكومية والمالك والموافقات\nأي تعديل على هيكل المبنى\nالأعمال على الخدمات خارج المساحة\nكل ما لم يُذكر أعلاه",
};
const STEPS_AR: Record<string, string> = {
  "Drawings and approvals": "المخططات والموافقات", "Site preparation": "تجهيز الموقع", "First fix: partitions and MEP": "القواطع والأعمال الكهروميكانيكية", "Ceilings, tiling and flooring": "الأسقف والبلاط والأرضيات", "Joinery and painting": "النجارة والدهان", "Furniture, lighting and styling": "الأثاث والإضاءة والتنسيق", "Snagging and handover": "المراجعة النهائية والتسليم",
};
const STAGES_AR: [RegExp, string][] = [[/advance|deposit|order|approval|signing/i, "الدفعة المقدمة"], [/deliver/i, "عند توريد المواد"], [/progress|during/i, "أثناء التنفيذ"], [/hand|complet|finish/i, "عند التسليم"]];
export const stepName = (lang: Lang, name: string) => (lang === "ar" ? (STEPS_AR[name] ?? name) : name);
export const stageName = (lang: Lang, name: string) => (lang === "ar" ? (STAGES_AR.find(([re]) => re.test(name))?.[1] ?? name) : name);
const UNITS_AR: Record<string, string> = { pcs: "قطعة", pc: "قطعة", set: "طقم", sqm: "م²", lm: "م.ط", m: "م", sheet: "لوح", roll: "لفة", unit: "وحدة", point: "نقطة", door: "باب", panel: "لوحة", job: "عمل", bag: "كيس", tin: "علبة", view: "منظر", visit: "زيارة", day: "يوم", hour: "ساعة", month: "شهر", kg: "كغ", l: "لتر" };
export const quantity = (lang: Lang, n: number, unit: string, en: string) => (lang === "ar" ? `${n.toLocaleString("en-US", { maximumFractionDigits: 3 })} ${UNITS_AR[unit] ?? unit}` : en);
