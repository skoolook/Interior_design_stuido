/** The staff screens in Arabic: nothing on them may be left without its words. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { ARABIC } from "@/lib/arabic";
import { planOf } from "@/lib/bring-service";
import { HANDOVER } from "@/lib/lifecycle";
import { KIND_SAYS, QUESTION_SAYS } from "@/lib/questions";
import { ENGLISH, sayWith, tongueOf } from "@/lib/say";
import { CHANGE_SAYS, CREW, SNAG_SAYS, crewText } from "@/lib/site";
import { CAUSES } from "@/lib/terms";

const APP = "src/app/(app)/";
const read = (f: string) => readFileSync(f, "utf8");
const has = (text: string, where: string) => assert.ok(Object.hasOwn(ARABIC, text), `No Arabic for "${text}" in ${where}`);
/** Every plain text in quotes after one of these words. */
const after = (code: string, before: string) => [...code.matchAll(new RegExp(`${before}\\s*"((?:[^"\\\\]|\\\\.)*)"`, "g"))].map((m) => m[1].replaceAll("\\'", "'"));

it("has Arabic for every sentence of the site screens, the tasks and the parts they use", () => {
  const files = [`${APP}site/page.tsx`, `${APP}projects/[id]/site/page.tsx`, `${APP}tasks/page.tsx`, `${APP}tasks/list.tsx`, `${APP}tasks/form.tsx`, `${APP}nav.tsx`, `${APP}layout.tsx`, "src/components/action-form.tsx", "src/components/photos-field.tsx", "src/components/pin-plan.tsx", "src/components/copy-link.tsx", "src/components/kept.tsx", "src/components/road.tsx"];
  let n = 0;
  for (const f of files) for (const s of after(read(f), "\\b(?:t|say)\\(")) { has(s, f); n++; }
  assert.ok(n > 170, `found only ${n}`);
  // Buttons are put into Arabic by the form itself.
  for (const f of files.filter((x) => /site\/page|tasks/.test(x))) for (const s of [...after(read(f), "label:"), ...after(read(f), "confirm:"), ...after(read(f), "PhotosField label=")]) has(s, f);
  for (const s of after(read(`${APP}layout.tsx`).split("const menu")[0], "(?:label|group):")) has(s, "the menu");
});
it("has Arabic for what is said back, also when something is wrong", () => {
  const own = read("src/app/actions/site.ts").split("// From the client's page")[0] + read("src/app/actions/site.ts").split("export async function askClient")[1].split("export async function answerQuestion")[0];
  for (const s of [...after(own, "return"), ...after(own, "required\\("), ...after(own, "refine\\([^\"]*,"), ...after(own, "[:?]").filter((x) => /^(Marked|Closed|Sent)/.test(x))]) if (!/^(question|material)$/.test(s)) has(s, "actions/site.ts");
  for (const s of after(read("src/lib/site-service.ts").split("// From the client")[0].split("This link is no longer in use")[0], "fail\\(")) has(s, "site-service.ts");
  for (const s of after(read("src/lib/question-service.ts").split("The studio changed this")[0], "fail\\(")) has(s, "question-service.ts");
  for (const s of after(read("src/components/use-saving.ts"), "(?:NO_SIGNAL|KEPT) =")) has(s, "use-saving.ts");
});
it("has Arabic for trades, states, reasons and steps", () => {
  const steps = planOf("2026-01-01", "2026-06-01", 0).map((s) => s.name);
  assert.equal(steps.length, 7);
  for (const s of [CREW, SNAG_SAYS, CHANGE_SAYS, KIND_SAYS, QUESTION_SAYS].flatMap((o) => Object.values(o)).concat(Object.values(CAUSES).map((c) => c.label), Object.values(HANDOVER).map((h) => h.label), steps)) has(s, "a list");
});
it("keeps every blank, and leaves no English behind", () => {
  const blanks = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
  for (const [en, ar] of Object.entries(ARABIC)) {
    assert.deepEqual(blanks(ar), blanks(en), en);
    assert.match(ar.replace(/\{\w+\}/g, ""), /[\u0600-\u06ff]|^[ {}()%:·]*$/, en);
    assert.doesNotMatch(ar.replace(/\{\w+\}|JPG|PNG|WebP/g, ""), /[A-Za-z]/, en);
  }
});
it("speaks either language", () => {
  const ar = tongueOf("ar", ARABIC);
  assert.equal(ENGLISH.t("{n} to fix", { n: 3 }), "3 to fix");
  assert.equal(ENGLISH.list(["a", null, "b"]), "a · b");
  assert.equal(ENGLISH.day("2026-12-05"), "5 Dec 2026");
  assert.equal(ar.t("{n} to fix", { n: 3 }), "للإصلاح: \u20683\u2069");
  assert.match(ar.day("2026-12-05"), /^5 ديسمبر 2026$/);
  assert.equal(ar.day(null), "—");
  assert.equal(ar.t("Something nobody wrote yet"), "Something nobody wrote yet");
  assert.equal(sayWith(ARABIC)("constructor"), "constructor");
  assert.equal(crewText({ hvac: 2, civil: 1 }, ar.t, "، "), "الأعمال المدنية والبناء 1، التكييف 2");
});
