/** The messages a salesperson sends most, ready to go. No database, so it can be unit-tested. */
import type { LeadStage, ProjectType, QuotationStatus } from "@/db/schema";

export const LANGS = { en: "English", ar: "العربية" } as const;
export type Lang = keyof typeof LANGS;
export type LinkKind = "visit" | "quote" | "room";
type Message = { label: string; link?: LinkKind; en: string; ar: string };
export const MESSAGES = {
  hello: { label: "First hello", link: "visit", en: "Hello {client}, this is {me} from {studio}. Thank you for asking about {project}. Could we come and see the space? Pick a time that suits you here: {link}", ar: "مرحباً {client}، معك {me} من {studio}. شكراً لاهتمامكم بمشروع {project}. هل يمكننا زيارة الموقع؟ يمكنكم اختيار الوقت المناسب هنا: {link}" },
  no_answer: { label: "No answer on the phone", link: "visit", en: "Hello {client}, {me} from {studio} here. I just tried to call about {project}. When is a good time to talk? Or book a visit straight away: {link}", ar: "مرحباً {client}، معك {me} من {studio}. حاولت الاتصال بكم بخصوص {project}. ما الوقت المناسب للحديث؟ أو يمكنكم حجز زيارة مباشرة: {link}" },
  visit: { label: "Confirm the visit", link: "visit", en: "Hello {client}, we look forward to seeing you on {when}. Please have the floor plan and any building rules ready if you can. Need another time? {link}", ar: "مرحباً {client}، نتطلع إلى لقائكم يوم {when}. يرجى تجهيز المخطط وتعليمات المبنى إن أمكن. لتغيير الموعد: {link}" },
  after_visit: { label: "After the visit", en: "Hello {client}, thank you for showing us the space today. We are working on the layout and the price for {project}, and I will send you both as soon as they are ready. {me}, {studio}", ar: "مرحباً {client}، شكراً لاستقبالكم لنا اليوم. نعمل الآن على المخطط والسعر لمشروع {project} وسأرسلهما لكم فور جاهزيتهما. {me}، {studio}" },
  room: { label: "Show the 3D room", link: "room", en: "Hello {client}, here is your space in 3D. Walk around it and try other colours and materials: {link}", ar: "مرحباً {client}، هذه مساحتكم بتصميم ثلاثي الأبعاد. تجولوا فيها وجربوا ألواناً ومواد أخرى: {link}" },
  quote: { label: "Send the quotation", link: "quote", en: "Hello {client}, your quotation for {project} is ready. You can read it and accept it here: {link} I'm happy to go through it with you.", ar: "مرحباً {client}، عرض السعر لمشروع {project} جاهز. يمكنكم الاطلاع عليه والموافقة هنا: {link} يسعدني شرحه لكم." },
  check_in: { label: "First follow-up", link: "quote", en: "Hello {client}, did you have a chance to look at the quotation for {project}? I can change materials or quantities to suit your budget. {link}", ar: "مرحباً {client}، هل تمكنتم من الاطلاع على عرض السعر لمشروع {project}؟ يمكنني تعديل المواد أو الكميات بما يناسب ميزانيتكم. {link}" },
  opened: { label: "They looked at it", link: "quote", en: "Hello {client}, is there anything in the quotation you would like me to explain or change? I'm available today. {link}", ar: "مرحباً {client}، هل هناك أي بند في عرض السعر ترغبون في توضيحه أو تعديله؟ أنا متاح اليوم. {link}" },
  last_try: { label: "Last follow-up", en: "Hello {client}, I haven't heard back about {project}, so I'll leave you in peace for now. If you want to go ahead later, just answer this message. {me}, {studio}", ar: "مرحباً {client}، لم يصلني ردكم بخصوص {project}، لذلك لن أزعجكم الآن. إذا رغبتم في المتابعة لاحقاً يكفي الرد على هذه الرسالة. {me}، {studio}" },
  thanks: { label: "Ask for a review", en: "Hello {client}, it was a pleasure to work on {project}. How is everything? A short review would help us a lot, and if you know someone who is planning a project, we'd be glad to help them too. {me}, {studio}", ar: "مرحباً {client}، سعدنا بالعمل على {project}. كيف كانت التجربة؟ تقييم قصير منكم يساعدنا كثيراً، وإن كنتم تعرفون من يخطط لمشروع يسعدنا خدمته أيضاً. {me}، {studio}" },
  win_back: { label: "Ask again later", en: "Hello {client}, {me} from {studio} here. How did {project} turn out? If anything is still open, we'd be happy to help.", ar: "مرحباً {client}، معك {me} من {studio}. كيف سار مشروع {project}؟ إن بقي أي شيء يسعدنا مساعدتكم." },
} satisfies Record<string, Message>;
export type MessageKey = keyof typeof MESSAGES;
export const MESSAGE_KEYS = Object.keys(MESSAGES) as MessageKey[];
export const messageInfo = (k: MessageKey): Message => MESSAGES[k];

export type Texts = Record<MessageKey, Record<Lang, string>>;
/** The studio's own wording on top of ours. */
export function textsFrom(rows: { key: string; lang: string; body: string }[]): Texts {
  const own = new Map(rows.map((r) => [`${r.key} ${r.lang}`, r.body]));
  return Object.fromEntries(MESSAGE_KEYS.map((k) => [k, { en: own.get(`${k} en`) ?? messageInfo(k).en, ar: own.get(`${k} ar`) ?? messageInfo(k).ar }])) as Texts;
}

export const FIELDS = ["client", "me", "studio", "project", "when", "link"] as const;
/** Fills in the fields. One that has no value goes, with the space it leaves behind. */
export const fill = (text: string, v: Partial<Record<(typeof FIELDS)[number], string | null>>) =>
  text.replace(/\{(\w+)\}/g, (all, k) => ((FIELDS as readonly string[]).includes(k) ? (v[k as "client"] ?? "") : all)).replace(/ {2,}/g, " ").trim();

type Moment = { stage: LeadStage; contacted: boolean; visitAt: Date | null; quote: QuotationStatus | null; quoteSentAt: Date | null; quoteOpened: boolean; followUps: number; room: boolean };
/** How a message calls the job. */
export const JOB_NAME: Record<Lang, Record<ProjectType, string>> = {
  en: { villa: "your villa", apartment: "your apartment", office: "your office", retail: "your shop", f_and_b: "your restaurant", hospitality: "your hotel", other: "your project" },
  ar: { villa: "الفيلا", apartment: "الشقة", office: "المكتب", retail: "المتجر", f_and_b: "المطعم", hospitality: "الفندق", other: "التصميم الداخلي" },
};
/** The message that fits right now. */
export function nextMessage(m: Moment, now = new Date()): MessageKey {
  if (m.stage === "won") return "thanks";
  if (m.stage === "lost") return "win_back";
  if (m.quote === "sent" && !m.quoteOpened && m.quoteSentAt && now.getTime() - m.quoteSentAt.getTime() < 86_400_000) return "quote";
  if (m.quote === "sent") return m.followUps >= 3 ? "last_try" : m.quoteOpened ? "opened" : "check_in";
  if (m.visitAt && m.visitAt > now) return "visit";
  if (m.visitAt && now.getTime() - m.visitAt.getTime() < 2 * 86_400_000) return "after_visit";
  if (m.stage === "design" && m.room) return "room";
  return m.stage === "new" && m.contacted ? "no_answer" : "hello";
}
