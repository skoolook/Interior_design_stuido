/** The usual requests to the assistant in Arabic, put into the English it reads. Null when it is something else. */
import { ARABIC } from "./arabic";
import { CHIPS } from "./ask";
import { western } from "./digits";

/** Letters that people write in more than one way become one. */
const plain = (s: string) => western(s).replace(/[\u064b-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[؟?!.،]/g, " ").replace(/\s+/g, " ").trim();

/** What stands under the box is understood as it is written there. */
const OFFERED = new Map(Object.values(CHIPS).flat().filter((c) => Object.hasOwn(ARABIC, c)).map((c) => [plain(ARABIC[c]), c]));
const ASKS: [RegExp, string][] = [
  [/^(لخص( لي)?( يومي)?|ملخص( يومي| اليوم)?|كيف يومي|صباح الخير|مساء الخير)$/, "Brief me"],
  [/^(ماذا بعد|ما التالي|ما هي مهامي( اليوم)?|مهامي( اليوم)?|ماذا (لدي|عندي)( اليوم)?|شو (عندي|باقي)( اليوم)?)$/, "What's next?"],
  [/^(المشاريع|مشاريعي|كيف (تسير )?المشاريع)$/, "Jobs"],
  [/^(ما المتاخر|ماذا تاخر|المتاخر|شو المتاخر)$/, "What is late?"],
  [/^(من هم )?(افضل )?(الموردون|الموردين|موردي|موردينا) (المفضلون|المفضلين)$/, "Who are my preferred suppliers?"],
  [/^(من هو |ما هو )?(افضل|احسن) (مورد|الموردين)( لدينا| عندنا)?$/, "Which supplier is the best?"],
  [/^(اي|من) (مورد|الموردين|موردين) (يجب ان |لازم )?(اتجنب|نتجنب|اتجنبه|اتجنبهم)$/, "Which suppliers should I avoid?"],
  [/^(انقل|اجل) (ما تبقي|الباقي|مهامي)( اليوم)? ((الي|ل) ?)?(الغد|غدا|بكره|بكرا)$/, "Move the rest to tomorrow"],
];
export function inEnglish(text: string): string | null {
  const s = plain(text);
  const chip = OFFERED.get(s);
  if (chip) return chip;
  const hit = ASKS.find(([re]) => re.test(s));
  if (hit) return hit[1];
  // "Remind me tomorrow at 4 to call the painter": the words of the reminder stay as they were said.
  const said = western(text).replace(/[\u064b-\u0652\u0640]/g, "").replace(/\s+/g, " ").trim();
  if (!/^(ذكرني|ذكريني|فكرني)( |$)/.test(said)) return null;
  let left = said.replace(/^\S+ ?/, ""), when = "", at = "";
  left = left.replace(/(^| )(بعد غد|بعد بكرة|غدا|غداً|بكرة|بكرا|اليوم)(?= |$)/, (_, a: string, w: string) => { when = /^بعد/.test(w) ? "day after tomorrow" : w === "اليوم" ? "today" : "tomorrow"; return a; });
  left = left.replace(/(^| )(?:في )?الساعة (\d{1,2})(?::(\d\d))?(?: ?(صباحا|صباحاً|ص|مساء|مساءً|م|ظهرا|ظهراً|عصرا|عصراً))?(?= |$)/, (_, a: string, h: string, m?: string, x?: string) => { at = ` at ${h}${m ? `:${m}` : ""}${x ? (/^ص/.test(x) ? " am" : " pm") : ""}`; return a; });
  left = left.replace(/\s+/g, " ").trim().replace(/^(أن|ان|بأن|بان) /, "").replace(/^ب(?=\S{3})/, "");
  return left.length < 3 ? null : `Remind me to ${left} ${when || (at ? "" : "today")}${at}`.replace(/\s+/g, " ");
}
