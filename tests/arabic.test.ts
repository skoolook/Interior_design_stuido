/** The staff screens in Arabic: nothing on them may be left without its words. */
import assert from "node:assert/strict";
import { FAULTS } from "@/lib/stock";
import { BUILD_LABEL } from "@/lib/workshop";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { SAFETY_LABEL, STEP_LABEL } from "@/lib/supply";
import { ARABIC } from "@/lib/arabic";
import { CHIPS } from "@/lib/ask";
import * as coach from "@/lib/coach";
import { DEPTS, healthOf } from "@/lib/depts";
import { DESKS, whoseMove } from "@/lib/flow";
import { habitText } from "@/lib/habits";
import { SEGMENTS } from "@/lib/segments";
import { QUOTE_STATUS_LABEL } from "@/lib/quotes";
import { inEnglish } from "@/lib/ask-ar";
import { briefText } from "@/lib/assistant";
import { planOf } from "@/lib/bring-service";
import { HANDOVER } from "@/lib/lifecycle";
import { KIND_SAYS, QUESTION_SAYS } from "@/lib/questions";
import { ACTIVITY_LABEL, CHANNEL_LABEL, LOST_REASONS, PROJECT_TYPE_LABEL, SCOPE_LABEL, STAGE_LABEL } from "@/lib/leads";
import { NAMES as OPTION_NAMES, guessRooms } from "@/lib/design-options";
import { ALLIES } from "@/lib/allies";
import { APPROVAL_LABEL, DESIGN_KIND_LABEL, NEEDS_FIRE_CERT, PLACES as PERMITS, STAGE_TITLE, usualApprovals } from "@/lib/approvals";
import { KIND_LABEL, PATTERN_LABEL } from "@/lib/materials";
import { KINDS as KINDS_OF_WORK } from "@/lib/boq";
import { LEVELS, LEVEL_LABEL, LOOKS } from "@/lib/levels";
import { UNIT_LABEL, WALL_LABEL } from "@/lib/cabinet";
import { DEPARTMENTS, OWN } from "@/lib/departments";
import { SCENES } from "@/lib/library";
import { SERVICES } from "@/lib/library-services";
import { MAKE_LABEL, WAY } from "@/lib/made-to-order";
import { MARKET_SEEN } from "@/lib/market";
import { PART_LABEL } from "@/lib/parts";
import { DIVIDERS, ROOMS, SPACES as KINDS_OF_SPACE } from "@/lib/planner";
import { PARTS, SET_KEYS, setInfo } from "@/lib/sets";
import { SAFETY, SHAPES } from "@/lib/shapes";
import { STARTERS } from "@/lib/space";
import { UAE_UNITS } from "@/lib/uae";
import { MESSAGE_KEYS, messageInfo } from "@/lib/messages";
import { PHASES } from "@/lib/lifecycle";
import { AUTHORITIES, AUTHORITY_KEYS, FACT_KEYS, KINDS as PLACES, KIND_KEYS, fact, linesFor } from "@/lib/boq";
import { CHECKED, MARKET_RATES } from "@/lib/uae";
import { E_INVOICING, billProblem } from "@/lib/billing";
import { LABELS } from "@/lib/bank";
import { auditBill } from "@/lib/audit";
import { openPoints, worksFor } from "@/lib/estimate";
import { SETS } from "@/lib/sets";
import { PLANS, QUESTIONS } from "@/lib/funnel";
import { SPACES } from "@/lib/planner";
import { visitText } from "@/lib/visits";
import { ANSWERS } from "@/lib/made-answers";
import { DONE, MADE, readAnswer, readDone, readMore, readable } from "@/lib/made";
import { ENGLISH, agoAr, sayWith, tongueOf } from "@/lib/say";
import { CHANGE_SAYS, CREW, SNAG_SAYS, crewText } from "@/lib/site";
import { FILE_KIND_LABEL } from "@/lib/files";
import { KINDS } from "@/lib/expenses";
import { PAY_SAYS } from "@/lib/pay";
import { DEMO_LIMIT } from "@/lib/demo-account";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/lib/roles";
import { GATES, PASS_SAYS, missingOf } from "@/lib/gate";
import { TRUCKS, readItems } from "@/lib/logistics";
import { western } from "@/lib/digits";
import { formAmount } from "@/lib/form-values";
import { ITEM_STAGE_LABEL, PO_STATUS_LABEL, PROGRESS_LABEL, TRADE_LABEL, UNITS } from "@/lib/procurement";
import { NOT_APPROVED } from "@/lib/procurement-service";
import { ROOM_KINDS, ROOM_PHOTOS, SIDES, SITE_ASKS, gapIn, readSize, siteRisks, suggestRisk, surveyGaps } from "@/lib/survey";
import { CAUSES } from "@/lib/terms";

const APP = "src/app/(app)/";
const read = (f: string) => readFileSync(f, "utf8");
const has = (text: string, where: string) => assert.ok(Object.hasOwn(ARABIC, text), `No Arabic for "${text}" in ${where}`);
/** Every plain text in quotes after one of these words. */
const after = (code: string, before: string) => [...code.matchAll(new RegExp(`${before}\\s*"((?:[^"\\\\]|\\\\.)*)"`, "g"))].map((m) => m[1].replaceAll("\\'", "'").replaceAll("\\n", "\n"));

it("has Arabic for every sentence of the site screens, the tasks and the parts they use", () => {
  const mine = ["page", "ask", "assistant", "ideas", "today", "rooms", "doors", "slabs", "studio-room", "shelf", "pulse", "hear", "move-rest", "habit-card"].map((f) => `${APP}dashboard/${f}.tsx`);
  const survey = ["page", "photo-slot", "site-answers"].map((f) => `${APP}survey/[leadId]/${f}.tsx`);
  const buying = ["layout", "changes", "checks/page", "items/[id]/page", "item-fields", "orders/[id]/draft-form", "page", "parts", "orders/page", "orders/[id]/page", "orders/[id]/all-came", "orders/[id]/same-check", "orders/[id]/file-form", "projects/[id]/page", "projects/[id]/schedule", "desk/page", "desk/track", "desk/say-card", "stock/page", "stock/ask-card", "workshop/page"].map((f) => `${APP}procurement/${f}.tsx`);
  const moving = [`${APP}logistics/layout.tsx`, `${APP}logistics/page.tsx`, ...["passes/page", "passes/[id]/page", "passes/[id]/share-pack", "setup/page", "route-card", "fields"].map((f) => `${APP}logistics/${f}.tsx`), "src/components/share-link.tsx", "src/app/trip/[token]/page.tsx", "src/app/po/[token]/page.tsx", "src/app/rfq/[token]/page.tsx", "src/app/rfq/[token]/better-price.tsx", "src/app/supplier/[token]/page.tsx", "src/app/supplier/[token]/stock-form.tsx", "src/components/quote-fields.tsx"];
  const office = [`${APP}spending/page.tsx`, `${APP}team/off/page.tsx`, `${APP}team/layout.tsx`, `${APP}team/day/page.tsx`, `${APP}team/day/copy.tsx`, `${APP}team/week/page.tsx`, "src/components/receipt-field.tsx"];
  const boss = [...["panels", "departments", "setup"].map((f) => `${APP}dashboard/${f}.tsx`), ...["page", "tide", "track"].map((f) => `${APP}overview/${f}.tsx`), `${APP}team/target.tsx`, `${APP}team/departments/parts.tsx`, `${APP}team/departments/page.tsx`, `${APP}team/results/page.tsx`, `${APP}team/page.tsx`, `${APP}team/invite-form.tsx`, `${APP}team/new-password.tsx`, `${APP}team/targets/page.tsx`, "src/components/copy-text.tsx", `${APP}leads/badges.tsx`];
  const selling = [...["page", "board", "new/page", "[id]/page", "[id]/lead-forms", "[id]/message-card", "[id]/design/page"].map((f) => `${APP}leads/${f}.tsx`), `${APP}referrals/page.tsx`, ...["lead-form", "segment-card", "standard-picks", "room/design-ideas", "tabs", "option-view"].map((f) => `src/components/${f}.tsx`)];
  const quoting = ["page", "parts", "[id]/page", "[id]/talk", "[id]/editor", "[id]/list/page", "[id]/list/list"].map((f) => `${APP}quotes/${f}.tsx`);
  const counting = ["layout", "page", "bank/page", "bank/reader", "audit/page", "rewards/page", "e-invoicing/page", "export/page"].map((f) => `${APP}accounts/${f}.tsx`);
  const papers = ["reports/page", "reports/files", "reports/bring", "partners/page", "partners/partner-form", "design/page", "design/parts", "design/upload", "design/[leadId]/page", "design/files/[id]/page", "materials/page", "materials/prices/page", "photo-form", "tasks/helpers/page", "search", "view-as"].map((f) => `${APP}${f}.tsx`);
  // Buttons of these screens are listed as { label: "…" }.
  const showing = [...["catalogue/page", "catalogue/[id]/page", "catalogue/fields", "catalogue/importer", "experience/page", "experience/plan/page", "experience/plan/planner", "experience/plan/measure-plan", "experience/products/[id]/page", "experience/rooms/[id]/page", "experience/sets/page", "experience/sets/[key]/page", "experience/sets/[key]/builder", "experience/sets/space/page", "experience/sets/space/builder", "experience/services/page"].map((f) => `${APP}${f}.tsx`),
    ...["studio", "looks", "parts", "plan", "product-view", "room-view", "workshop"].map((f) => `src/components/room/${f}.tsx`), "src/components/stepper.tsx", "src/app/room/[token]/client-room.tsx"];
  const library = [...["procurement/library/page", "procurement/library-pick", "catalogue/word", "design/materials", "quotes/[id]/check"].map((f) => `${APP}${f}.tsx`), "src/app/supplier/[token]/page.tsx", "src/app/supplier/[token]/stock-form.tsx"];
  const files = [...library, `${APP}admin/page.tsx`, `${APP}accounts/salaries/page.tsx`, `${APP}accounts/tax/page.tsx`, "src/app/payslip/[id]/page.tsx", ...showing, ...papers, "src/components/room/model-view.tsx", ...mine, ...quoting, ...counting, ...boss, ...selling, ...office, ...survey, ...buying, ...moving, `${APP}focus/focus.tsx`, `${APP}live.tsx`, `${APP}ask-anywhere.tsx`, `${APP}projects/parts.tsx`, `${APP}procurement/item-fields.tsx`, `${APP}procurement/profit/page.tsx`, ...["automations/layout", "automations/page", "automations/switch", "automations/enquiries/page", "automations/messages/page", "automations/own/page", "automations/own/builder", "automations/own/buttons", "board/page", "messages/page", "settings/page", "settings/settings-form", "settings/brand-field", "settings/backup/page", "settings/backup/restore-form", "account/page", "account/code", "account/two-step"].map((f) => `${APP}${f}.tsx`), ...["layout", "page", "import-form", "calls/page", "campaigns/page", "forecast/page", "funnel/page", "partners/page", "plans/page", "reviews/page"].map((f) => `${APP}customers/${f}.tsx`), ...["rfqs/[id]/page", "rfqs/[id]/award-form", "rfqs/[id]/ask-form", "quotes/[id]/page", "invoices/page", "prices/page", "suppliers/page", "suppliers/rating", "suppliers/supplier-form", "suppliers/new/page", "suppliers/[id]/page", "suppliers/[id]/people", "suppliers/[id]/live-side"].map((f) => `${APP}procurement/${f}.tsx`), `${APP}procurement/items/[id]/page.tsx`, `${APP}procurement/orders/[id]/draft-form.tsx`, `${APP}projects/page.tsx`, `${APP}projects/[id]/page.tsx`, `${APP}projects/payments.tsx`, `${APP}projects/[id]/safety/page.tsx`, `${APP}projects/[id]/time/page.tsx`, `${APP}site/page.tsx`, `${APP}projects/[id]/site/page.tsx`, `${APP}tasks/page.tsx`, `${APP}tasks/list.tsx`, `${APP}tasks/form.tsx`, `${APP}nav.tsx`, `${APP}layout.tsx`, "src/components/action-form.tsx", "src/components/photos-field.tsx", "src/components/pin-plan.tsx", "src/components/copy-link.tsx", "src/components/kept.tsx", "src/components/road.tsx"];
  let n = 0;
  for (const f of files) for (const s of [...after(read(f), "(?<!voice\\.)\\b(?:t|say)\\("), ...[...read(f).matchAll(/\b(?:t|say)\([^("<]+ \? "([^"]+)" : "([^"]+)"/g)].flatMap((m) => [m[1], m[2]])]) { has(s, f); n++; }
  assert.ok(n > 480, `found only ${n}`);
  // A sentence with a gap to fill is always for a person, also where it is chosen by nested conditions.
  for (const f of new Set(files)) for (const [, text] of read(f).matchAll(/(?:[?:(] |[(])"([^"<>=`\n]*\{[a-z][a-z0-9]*\}[^"<>=`\n]*)"/g)) if (!text.includes("${") && /[A-Za-z]/.test(text.replace(/\{\w+\}/g, ""))) has(text, f);
  // Buttons are put into Arabic by the form itself.
  for (const f of files.filter((x) => /site\/page|projects\/|tasks|survey|habit|spending|team\/(off|week|departments|results|targets|page)|logistics|leads\/\[id\]|quotes|accounts|procurement\/(desk|stock|workshop)|components\/(road|segment-card|standard-picks|room)/.test(x))) for (const s of [...after(read(f), "label:"), ...after(read(f), "confirm:"), ...after(read(f), "PhotosField label=")]) has(s, f);
  for (const s of after(read(`${APP}layout.tsx`).split("const menu")[0], "(?:label|group):")) has(s, "the menu");
});
it("has Arabic for what is said back, also when something is wrong", () => {
  const own = read("src/app/actions/site.ts").split("// From the client's page")[0] + read("src/app/actions/site.ts").split("export async function askClient")[1].split("export async function answerQuestion")[0];
  for (const s of [...after(own, "return"), ...after(own, "required\\("), ...after(own, "refine\\([^\"]*,"), ...after(own, "[:?]").filter((x) => /^(Marked|Closed|Sent)/.test(x))]) if (!/^(question|material)$/.test(s)) has(s, "actions/site.ts");
  for (const s of after(read("src/lib/site-service.ts").split("// From the client")[0].split("This link is no longer in use")[0], "fail\\(")) has(s, "site-service.ts");
  for (const s of after(read("src/lib/question-service.ts").split("The studio changed this")[0], "fail\\(")) has(s, "question-service.ts");
  for (const s of after(read("src/components/use-saving.ts"), "(?:NO_SIGNAL|KEPT) =")) has(s, "use-saving.ts");
});
it("has Arabic for everything about a lead that is chosen from a list", () => {
  const guessed = Object.keys(PROJECT_TYPE_LABEL).flatMap((k) => guessRooms(k as keyof typeof PROJECT_TYPE_LABEL, 200).map((r) => r.name));
  const lead = [...Object.values(SCOPE_LABEL), ...Object.values(CHANNEL_LABEL), ...Object.values(ACTIVITY_LABEL), ...LOST_REASONS, ...Object.values(STAGE_LABEL), ...Object.values(PROJECT_TYPE_LABEL), ...Object.values(LEVEL_LABEL), ...Object.values(LOOKS).map((l) => l.label), ...Object.values(LOOKS).map((l) => l.hint), ...OPTION_NAMES, ...guessed, ...PHASES, ...MESSAGE_KEYS.map((k) => messageInfo(k).label), ...Object.values(ALLIES).map((a) => a.label)];
  for (const s of Object.values(SEGMENTS)) lead.push(s.label, s.cares, s.ask, ...s.categories);
  for (const q of Object.values(QUESTIONS).flat()) lead.push(q.ask, ...q.options.filter((o) => /[a-z]/i.test(o)));
  for (const s of Object.values(SPACES)) for (const y of Object.values(s.styles)) lead.push(y.label, y.hint);
  lead.push(...after(read("src/lib/lifecycle.ts"), "\\bc\\("), ...after(read("src/lib/leads.ts").split("const parts: ScorePart[]")[1].split("return")[0], "label:"), ...after(read("src/lib/planner.ts").split("export function planArea")[1].split("\n}")[0], "note:"));
  for (const s of lead) has(s, "a lead");
  for (const s of after(read("src/lib/options-service.ts").split("export async function chooseOption")[0], "fail\\(")) if (!/^This link/.test(s)) has(s, "options-service.ts");
  for (const s of after(read("src/app/actions/survey.ts").split("// Design options")[1].split("// The client's side")[0], "(?:return|on \\?|:)")) has(s, "design options");
  const act = read("src/app/actions/leads.ts").split("const partnerSchema")[0] + read("src/app/actions/leads.ts").split("export async function setSegment")[1];
  for (const s of [...after(act, "(?:error|ok|message):"), ...after(act, "(?:min|email)\\((?:\\d+, )?")]) has(s, "actions/leads.ts");
  for (const s of after(read("src/lib/lead-service.ts").split("export async function teamBooks")[1].split("export async function saveVisitHours")[0], "fail\\(")) has(s, "lead-service.ts");
});
it("reads the history of a lead in Arabic, and leaves what the client wrote", () => {
  const ar = tongueOf("ar", ARABIC), plain = (s: string) => readMore(ar, s).replace(/Meadow|Oak|Tiles|Rival|AED|[A-Z]+-\d+/g, "");
  const said = "New → Qualified|Negotiation → Won · contract AED 5,000|Quoted → Lost · Price too high|Quoted → Lost · Chose a competitor (Rival, AED 5,000)|Quoted → Lost · Other (Rival)|Status updated: Design|Lead created (self-generated)|Lead created (partner referral)|Lead referred by partner|Lead reassigned|Passed to the next salesperson: nobody had called|Passed on: the salesperson left the team|Brought in from Excel. The list had no progress, so the programme starts as planned. Correct it if the site is behind|Came from the call list|Meadow accepted Q-0012 for AED 5,000 before VAT|Meadow accepted Q-0012 for AED 5,000 before VAT, with 2 extras|Meadow declined Q-0012|Sent by Oak|Not sent by a partner|Removed \"Oak\" from the approvals|Removed the file \"Oak\"|Meadow gave 5 of 5 stars|Q-0012 is now AED 5,000 before VAT, down from AED 6,000|Meadow chose the design \"Oak\"|Meadow chose the 3D room \"Oak\"|Started version 2 of Q-0012|Opened the site survey again|Meadow approved change 2, Tiles for AED 500 before VAT|Meadow declined change 2, Tiles, AED 500 less before VAT|Meadow confirmed the handover|Meadow agreed to the final account of AED 500|Handed over by your automation \"Oak\"|Stage: Design|Quiet for 12 days|Fits what you sell|Knows you already|Site visit booked|Opened the quotation this week|Survey finished, 3 rooms measured.|Survey started, 1 room so far.|Moved to Design|3 designs are ready to look at|Made for the 1 room in the finished survey.|Made for the 4 rooms measured so far.".split("|");
  const at = new Date("2027-01-04T06:00:00Z");
  said.push(...["booked for", "moved to"].flatMap((x) => [`Site visit ${x} ${visitText(at)}`, `Site visit ${x} ${visitText(at)}, by the client`]), ...Object.values(DESIGN_KIND_LABEL).filter((k) => k !== "3D model").flatMap((k) => [`Added ${k.toLowerCase()} "Oak"`, `Added ${k.toLowerCase()} "Oak", revision 2`]), "Added 3D model \"Oak\"", "Added 3D model \"Oak\", revision 2", ...Object.values(KINDS_OF_WORK).map((k) => `Filled Q-0012 from the list of works for a ${k.toLowerCase()}`));
  assert.deepEqual(said.filter((s) => /[A-Za-z]/.test(plain(s))).map((s) => `${s} => ${readMore(ar, s)}`), []);
  assert.match(readMore(ar, `Site visit booked for ${visitText(at)}`), /الاثنين 4 يناير، 10:00/);
  assert.match(readMore(ar, "Meadow declined Q-0012: too much"), /\u2068too much\u2069/);
});
it("has Arabic for everything the supplier desk says", () => {
  const rules = read("src/lib/supply.ts"), desk = read("src/lib/supply-service.ts");
  const page = read(`${APP}procurement/desk/page.tsx`).split("const ABOUT")[1].split("export default")[0];
  const said = ["Done", "Next", "Late", "Later", ...Object.values(STEP_LABEL), ...Object.values(SAFETY_LABEL), ...after(rules, "\\bt\\("), ...[...rules.matchAll(/, (?:o\.advanceBilled \? )?"([A-Z][^"]+\.)"/g)].map((m) => m[1]), ...after(rules, "\\? \"[^\"]+\" :"), ...[...rules.matchAll(/add\("\w+", \w+, \w+, "([^"]+)", "([^"]+)", "([^"]+)"/g)].flatMap((m) => m.slice(1, 4)), ...after(page, "\\w:"), ...after(desk, "fail\\(").filter((s) => !/^This (link|order can)/.test(s)), ...after(desk, "note:"), ...after(read("src/lib/whatsapp.ts"), "why:"), ...after(read("src/app/actions/supply.ts"), "save\\("), ...after(read("src/app/actions/supply.ts"), "[?:]").filter((s) => /^[A-Z]/.test(s))];
  assert.ok(said.length > 90, `found only ${said.length}`);
  for (const s of said) if (/^[A-Z{]/.test(s)) has(s, "the supplier desk");
});
it("has Arabic for everything the store says", () => {
  const said = [...Object.values(BUILD_LABEL), ...after(read("src/lib/workshop-service.ts"), "fail\\("), ...after(read("src/app/actions/workshop.ts"), "(?:return|=== \"stopped\" \\?|min\\(1,)"), ...Object.values(FAULTS).flatMap((f) => [f.says, f.why]), ...after(read("src/lib/stock-service.ts"), "fail\\("), ...[...read("src/app/actions/stock.ts").matchAll(/\["([^"]+)"/g)].map((m) => m[1])];
  assert.ok(said.length > 25, `found only ${said.length}`);
  for (const s of said) has(s, "the store");
});
it("has Arabic for permits, papers, materials and market prices", () => {
  for (const p of Object.keys(PERMITS) as (keyof typeof PERMITS)[]) for (const k of Object.keys(PROJECT_TYPE_LABEL) as (keyof typeof PROJECT_TYPE_LABEL)[]) for (const a of usualApprovals(p, k)) for (const s of [PERMITS[p].label, a.name, a.authority, ...a.docs.map((d) => d.name)]) has(s, "approvals.ts");
  for (const s of [...Object.values(APPROVAL_LABEL), ...Object.values(STAGE_TITLE), ...NEEDS_FIRE_CERT, ...Object.values(KIND_LABEL), ...Object.values(PATTERN_LABEL), ...MARKET_RATES.flatMap((r) => [r.group, r.name, r.note ?? r.name])]) has(s, "a list");
  for (const f of ["design-service", "room-service", "bring-service"]) for (const s of after(read(`src/lib/${f}.ts`), "fail\\(")) has(s, f);
  for (const s of after(read("src/lib/bring.ts"), "skip\\(")) has(s, "bring.ts");
  for (const s of after(read("src/lib/report-service.ts").split("const REPORTS")[1].split("reportsFor")[0], "\\b(?:name|hint):")) has(s, "report-service.ts");
  for (const s of after(read(`${APP}layout.tsx`), "label:")) has(s, "the pages that search finds");
});
it("has Arabic for everything a room, a set and a plan can be", () => {
  const said: string[] = [...PARTS, ...Object.values(DIVIDERS), ...Object.values(MAKE_LABEL), ...Object.values(WAY).flat(), ...Object.values(LEVEL_LABEL), ...LEVELS.map((l) => `As the ${LEVEL_LABEL[l].toLowerCase()} choice`), MARKET_SEEN, ...Object.keys(DEPARTMENTS), OWN, ...Object.values(DEPARTMENTS).flat(), ...SERVICES.map(([c]) => c)];
  for (const s of Object.values(KINDS_OF_SPACE)) said.push(s.label, s.main, ...Object.values(s.styles).flatMap((x) => [x.label, x.hint]));
  for (const r of Object.values(ROOMS)) said.push(r.label, r.many);
  for (const s of Object.values(SHAPES)) said.push(s.label);
  for (const s of Object.values(SAFETY)) said.push(s.label);
  for (const s of Object.values(SCENES)) said.push(s.label, s.hint);
  for (const s of Object.values(LOOKS)) said.push(s.label, s.hint);
  for (const s of Object.values(STARTERS)) said.push(s.ask);
  for (const s of Object.values(SEGMENTS)) said.push(s.label, s.cares, s.ask);
  for (const u of UAE_UNITS) said.push(u.name);
  for (const k of SET_KEYS) { const s = setInfo(k); said.push(s.label, s.hint, ...Object.values(s.types).flatMap((x) => [x.label, x.hint]), ...Object.values(s.asks).map((x) => x.label)); }
  said.push(...Object.values(UNIT_LABEL), ...Object.values(WALL_LABEL), ...Object.values(PART_LABEL), "In stock", "Not available", "To order", "{a} runs {n} mm past the end of the wall", "{a} is taller than the room", "{a} and {b} are in the same place");
  said.push(...after(read("src/lib/market.ts"), "what:"));
  const code = (f: string) => read(`src/components/room/${f}.tsx`);
  said.push(...after(code("studio"), "(?:label|extra|none)="), ...after(code("studio"), "\\[\"[a-z]+\", "), ...after(code("studio"), "(?:text|error):").filter(Boolean), ...after(code("studio"), "none=").flat(), ...after(code("parts"), "none=")
    , ...after(code("looks").split("const STATE")[1].split("}")[0], ":"), ...after(code("looks"), "error:"), ...after(code("workshop"), "\\[\"[a-z]+\", "), ...after(code("workshop").split("const RATE_LABEL")[1].split("};")[0], ":"), ...["Hinges", "Drawer runners, pairs", "Handles", "Legs", "Hanging rails", "Shelf pins"], ...after(code("product-view").split("const PLACE")[1].split("}")[0], ":"), ...after(code("room-view"), "\\[\"[a-z]+\", "));
  for (const m of code("studio").matchAll(/(?:cushion|second|legs): \["([^"]+)"/g)) said.push(m[1]);
  for (const m of read("src/lib/cabinet.ts").matchAll(/name: "([A-Z][^"]+)"/g)) said.push(m[1]);
  said.push(...after(read(`${APP}catalogue/importer.tsx`), "(?:failed:|SheetError\\()"), ...after(read("src/lib/space.ts"), "\\bwhy:(?: rows.length \\?)?"), "Add a set to start");
  for (const [f, words] of [["experience/plan/planner", "\\[\"(?:[a-z]|none|square|round)\", "], ["experience/products/[id]/page", "\\[(?=\"[A-Z])"]] as const) said.push(...after(read(`${APP}${f}.tsx`), words));
  for (const f of ["reports/files", "catalogue/page", "catalogue/[id]/page", "experience/page", "experience/plan/planner", "experience/products/[id]/page", "experience/rooms/[id]/page", "experience/services/page", "experience/sets/[key]/builder", "experience/sets/space/builder"]) said.push(...after(read(`${APP}${f}.tsx`), "\\blabel:(?: \\w+\\.\\w+ \\? \"[^\"]+\" :)?"));
  said.push("Budget level", "On the left", "In the middle", "On the right", "All spaces", "Used in one room", "Used in {n} rooms", "As it comes", "Same as the rest", "No doors", "Needs {n}", "{n} m²", "Kept with the job", "Making them", ...["soft", "metal", "wood"].flatMap((_, n) => ["Use on all upholstery in the room", "Use on all metal in the room", "Use on all wood in the room"][n]));
  for (const f of ["actions/studio", "actions/rooms"]) said.push(...after(read(`src/app/${f}.ts`), "(?:sayMany|refine|uuid)\\((?:[^\")]*, )?"), ...after(read(`src/app/${f}.ts`), "ProcurementError\\("));
  for (const f of ["studio-service", "bargain-service", "supplier-link"]) said.push(...after(read(`src/lib/${f}.ts`), "fail\\("));
  for (const s of new Set(said)) has(s, "a list");
});
it("has Arabic for trades, states, reasons and steps", () => {
  const steps = planOf("2026-01-01", "2026-06-01", 0).map((s) => s.name);
  assert.equal(steps.length, 7);
  for (const s of [CREW, SNAG_SAYS, CHANGE_SAYS, KIND_SAYS, QUESTION_SAYS].flatMap((o) => Object.values(o)).concat(Object.values(CAUSES).map((c) => c.label), Object.values(HANDOVER).map((h) => h.label), steps)) has(s, "a list");
});
it("has Arabic for everything a delivery can say", () => {
  const order = read(`${APP}procurement/orders/[id]/page.tsx`), quoted = (code: string) => [...code.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  for (const s of [PO_STATUS_LABEL, PROGRESS_LABEL, ITEM_STAGE_LABEL, TRADE_LABEL, FILE_KIND_LABEL].flatMap((o) => Object.values(o) as string[]).concat(UNITS, Object.values(TRUCKS).map((x) => x.label), NOT_APPROVED, "Record delivery", "Remove")) has(s, "a list");
  for (const s of quoted(order.split("const REJECTED = ")[1].split(";")[0])) has(s, "the reasons");
  for (const s of after(read(`${APP}procurement/orders/page.tsx`).split("const FILTERS")[1].split("] as const")[0], '\\["\\w+",')) has(s, "the filters");
  const service = read("src/lib/procurement-service.ts"), part = (from: string, to: string) => service.split(from)[1].split(to)[0];
  const acts = read("src/app/actions/procurement.ts").split("export async function recordReceipt")[1], mine = acts.split("/** Goods that")[0] + acts.split("// Files ---")[1].split("// Invoices ---")[0];
  for (const s of [...after(part("export async function recordReceipt", "// Supplier invoices"), "fail\\("), ...after(part("export async function addFile", "/** True while a job has orders"), "fail\\("), ...after(mine, "(?:save|required|ProcurementError)\\("), ...after(mine, "!!v,")]) has(s, "checking in");
  assert.equal(ar.qty(12.5, "sqm"), "12.5 متر مربع"); assert.equal(ar.qty(3), "3"); assert.equal(ar.qty(2, "crate"), "2 crate"); assert.equal(ar.qty(24, "sheets"), "24 لوح"); assert.equal(ar.qty(2, "boxes"), "2 صندوق"); assert.equal(ENGLISH.qty(2, "set"), "2 sets");
  const says = (s: string) => readable(ar, s).replace(/[\u2068\u2069\u200f]/g, "");
  assert.equal(says("Only 4 sets of Oak, natural is still due. Reject the extra."), "المتبقي من Oak, natural هو 4 طقم فقط. ارفض الزائد.");
  for (const s of ["Say why Oak was rejected", "The client hasn't approved a choice for Oak. Reject it instead.", "Compare Oak with what the client approved, and say if it is the same", "Accepted must be a number", "An order can hold 30 files. Remove one first."]) assert.doesNotMatch(bare(readable(ar, s)), /[A-Za-z]/, s);
});
it("has Arabic for trips, gate passes and the driver", () => {
  for (const s of [...Object.values(PASS_SAYS), ...Object.values(GATES).map((g) => g.label), "Load", "Unload", "Loaded and unloaded", "Everything is loaded", "Everything is unloaded", "Done", "In on {day}", "Out on {day}"]) has(s, "a list");
  for (const s of after(read("src/lib/move-service.ts").split("export async function driverDid")[1].split("/** For the supplier")[0], "fail\\(")) has(s, "driverDid");
  const facts = { day: "2026-01-01", items: [], driverName: null, driverPhone: null, driverIdNo: null, plate: null };
  const missing = [...missingOf(facts, { kind: "jafza", hostEmail: null }, [], "2026-01-02"), ...missingOf(facts, { kind: "jafza", hostEmail: null }, [{ kind: "company", name: "Licence", expiresOn: "2025-12-01" }], "2026-01-01")];
  assert.ok(missing.length > 12);
  for (const s of [...missing, "This trip is on 5 Jan 2027", "Rejected goods of PO-0012", "GRN-0012 from the store", "This delivery isn't coming any more. Tell the gate.", "The day changed. Ask the gate again.", "The day moved from 5 Jan 2027 to 7 Jan 2027. Ask the gate again.", "The list of goods changed. Ask the gate again."]) { const said = readable(ar, s); assert.notEqual(said, s, s); assert.doesNotMatch(bare(said), /[A-Za-z]/, s); }
  assert.match(ar.longDay("2026-12-27"), /27 ديسمبر/); assert.equal(ENGLISH.longDay("2026-12-27"), "Sunday 27 December");
});
it("has Arabic for spending and time off", () => {
  for (const s of [...Object.values(KINDS), ...Object.values(ROLE_LABELS), "{n} entry", "{n} entries", "To {n} person", "To {n} people", "{n} day", "{n} days", "Taken back", "Taken off", "Take this off the list?", "Back at work today?", "Back early", "Take it back"]) has(s, "a list");
  for (const f of ["expense-service", "time-off-service"]) for (const s of after(read(`src/lib/${f}.ts`), "fail\\(")) has(s, f);
  for (const f of ["spending", "time-off"]) for (const s of after(read(`src/app/actions/${f}.ts`), "(?:return|ProcurementError\\(|min\\(2,|max\\(120,|yes \\?|[a-z\")] :)")) if (/^[A-Z]/.test(s)) has(s, f);
  for (const s of after(read("src/lib/time-off.ts").split("spanProblem")[1].split("const MONTHS")[0], "return")) has(s, "time-off.ts");
  for (const s of ["The same amount is there from the same person, 5 Jan 2027: Taxi.", "Omar is away too then. Choose someone else.", "You have 5 Jan 2027 already", "Omar has 5 Jan 2027 to 7 Jan 2027 already", "Choose 120 days at most"]) assert.doesNotMatch(bare(readable(ar, s)), /[A-Za-z]/, s);
});
it("has Arabic for the lists on My day, One by one and the site survey", () => {
  const lists = [ROOM_KINDS, SITE_ASKS].flatMap((o) => Object.values(o) as { label: string; why?: string; photo?: string; options?: Record<string, string> }[]).flatMap((a) => [a.label, a.why, a.photo, ...Object.values(a.options ?? {})]).filter((x): x is string => !!x);
  for (const s of [...lists, ...Object.values(SIDES), ...Object.values(ROOM_PHOTOS), ...Object.values(PROJECT_TYPE_LABEL), ...CHIPS.surveyor!]) has(s, "a list");
  const quoted = (code: string) => [...code.matchAll(/"([A-Z][^"]*)"/g)].map((m) => m[1]);
  for (const s of quoted(read(`${APP}focus/focus.tsx`).split("const KIND")[1].split("/** The day,")[0])) has(s, "focus.tsx");
  const doors = read(`${APP}dashboard/doors.tsx`), open = doors.split("surveyor: [")[1].split("]")[0].match(/\w+/g)!;
  for (const k of open) for (const s of quoted(new RegExp(`\\n  ${k}: (.*)`).exec(doors)![1])) has(s, "doors.tsx");
  for (const s of after(read("src/lib/survey-service.ts"), "fail\\(")) has(s, "survey-service.ts");
  for (const s of after(read("src/app/actions/survey.ts").split("// Design options")[0], "(?:return|required\\(|ProcurementError\\()")) has(s, "actions/survey.ts");
});
const ar = tongueOf("ar", ARABIC);
const bare = (s: string) => s.replace(/\u2068[^\u2069]*\u2069/g, "");
it("reads every kind of task Fitwise makes in Arabic", () => {
  // Everything in ${} becomes a name, a number or a date, whichever the sentence takes.
  const days = (s: string) => s.replace(/\$\{plural\([^{}]*"day"\)\}/g, "7 days");
  const either = (s: string): string[] => { const m = /\$\{[^{}?]*\?[^{}]*?"([^"]*)" : "([^"]*)"\}/.exec(s); return m ? [m[1], m[2]].flatMap((x) => either(s.replace(m[0], x))) : [s]; };
  const tries = (s: string) => ["Xx", "7", "5 Dec 2026", "AED 1,200", "PO-0012"].map((x) => s.replace(/\$\{[^{}]*\}/g, x)).concat(s.replace(/\$\{[^{}]*(?:number|no)\}/g, "PO-0012").replace(/\$\{(?:money|moneyShort)\([^{}]*\}/g, "AED 1,200").replace(/\$\{(?:dayText|timeText)[^{}]*\}/g, "5 Dec 2026").replace(/\$\{[^{}]*(?:\.no|stars)\}/g, "7").replace(/\$\{[^{}]*\}/g, "Xx"));
  const missing: string[] = [];
  let n = 0;
  for (const f of ["automation-service", "move-service", "instead-service", "closing-service", "question-service", "terms-service", "lead-service", "site-service", "today", "coach"]) {
    for (const line of read(`src/lib/${f}.ts`).split("\n").filter((l) => /make\(tx|say\(`|key: `won:|title: `|\btask: `/.test(l) && !/insert\(/.test(l)))
      for (const m of line.matchAll(/(?:title: |task: |, "(?:buy|run)", )(?:`((?:[^`$]|\$\{[^{}`]*\})*)`|"([^"]+)")/g)) {
        const s = m[1] ?? m[2];
        n++;
        if (/\$\{(HOW\[|j\.title|(\(?names)|said)/.test(s) || /\} \$\{said\}/.test(s)) continue; // Read below, with their own words.
        for (const e of either(days(s))) if (!tries(e).some((x) => { const said = readable(ar, x); return said !== x && !/[A-Za-z]/.test(bare(said)); })) missing.push(`${f}: ${e}`);
      }
  }
  for (const s of ["Call Omar", "WhatsApp Omar", "Email Omar", "Omar said no to: Oak", "Omar approved: Oak", "Omar answered: Oak", "Omar agreed to 3 more days", "Omar wants to talk about the delay", "RFQ-0001: send their link again to Xx", "RFQ-0001: ask for a price from Xx", "RFQ-0001: ask for an answer from Xx"]) assert.notEqual(readable(ar, s), s);
  assert.ok(n > 75, `found only ${n}`);
  assert.deepEqual(missing, []);
});
it("keeps what people wrote, and puts days, hours and amounts in their place", () => {
  const says = (s: string) => readable(ar, s).replace(/[\u2068\u2069\u200f]/g, "");
  assert.equal(says("Send me photos of the tile samples"), "Send me photos of the tile samples");
  assert.equal(says("Measure Palm Apartment, Palm Jumeirah"), "قياس Palm Apartment, Palm Jumeirah");
  assert.equal(says("Call Sara again"), "اتصل مرة أخرى: Sara");
  assert.equal(says("PO-0012 is 3 days late"), "PO-0012 متأخر، عدد الأيام: 3");
  assert.equal(says("Due 28 Dec 2026"), "الموعد 28 ديسمبر 2026");
  assert.equal(says("Site visit with Noor, 2:30 pm"), "زيارة الموقع مع Noor، الساعة 14:30");
  assert.equal(says("The numbers are filled in. Add what held you up, and what comes next."), "الأرقام مكتوبة مسبقاً. أضف ما عطّلك وما هي الخطوة التالية.");
  assert.equal(says("Villa 7 · due 5 Dec 2026 · from Omar"), "Villa 7 · الموعد 5 ديسمبر 2026 · من Omar");
  assert.equal(says("Demo Owner is waiting for: Measure Villa 7"), "Demo Owner ينتظر: قياس Villa 7");
  assert.equal(readable(ENGLISH, "Measure Villa 7"), "Measure Villa 7");
  assert.equal(readable(ar, null), null);
  const lines = briefText({ tasks: [{ title: "Measure Villa 7", late: true }, { title: "Book the lift" }], reminders: [{ title: "Call Omar", at: "16:00" }], waiting: [{ who: "Sara", title: "Price Q-0001" }], ready: 2 });
  assert.deepEqual(lines.map(says), ["مهامك اليوم: 2، منها متأخر: 1. ابدأ بهذه: قياس Villa 7.", "الساعة 16:00: اتصل: Omar.", "ما زلت تنتظر من Sara: تسعير Q-0001.", "الجاهز لموافقتك: 2."]);
  for (const [en, words] of [...Object.entries(MADE), ...Object.entries(DONE), ...Object.entries(ANSWERS)]) { const of = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort(); assert.deepEqual(of(words), of(en), en); assert.doesNotMatch(words.replace(/\{\w+\}/g, ""), /[A-Za-z]/, en); }
});
it("has Arabic for what planning a trip or a pass says back", () => {
  const act = read("src/app/actions/moves.ts").split("// Without signing in")[0];
  for (const s of [...after(act, "save\\("), ...after(act, "must\\("), ...after(act, "refine\\([^\"]*,"), ...after(act, "ProcurementError\\("), ...after(act, "(?:sent|approved|cancelled|again):")]) if (s) assert.notEqual(readable(ar, s), s, s);
  for (const s of after(act, "dayMust\\(")) { has(`Choose the ${s}`, "moves.ts"); has(`Enter a valid ${s}`, "moves.ts"); }
  for (const s of after(act, "formDay\\(")) has(`Enter a valid ${s}`, "moves.ts");
  for (const f of ["move-service", "pass-service"]) for (const s of after(read(`src/lib/${f}.ts`).split("This link is not valid")[0], "fail\\(")) if (!/^This link/.test(s)) has(s, f);
  for (const g of Object.values(GATES)) for (const k of g.know) has(k, "gate.ts");
  const says = (s: string) => readable(ar, s).replace(/[\u2068\u2069\u200f]/g, "");
  assert.equal(says("This is too much for a 3-ton truck"), "الحمولة أكبر من سعة: شاحنة 3 أطنان");
  assert.equal(says("Saved. It has 12 boxes, and Fitwise fills the ones it is sure of."), "تم الحفظ. فيه خانات عددها 12، وتُعبأ الخانات المؤكدة تلقائياً.");
  assert.equal(says("The numbers are filled in. Add what held you up, and what comes next. · due 5 Dec 2026"), "الأرقام مكتوبة مسبقاً. أضف ما عطّلك وما هي الخطوة التالية. · الموعد 5 ديسمبر 2026");
});
it("takes numbers from an Arabic keyboard", () => {
  assert.equal(formAmount("The amount").parse("٣٥٫٥٠"), 3550);
  assert.equal(formAmount("The amount").parse("١٬٢٠٠"), 120_000);
  assert.equal(formAmount("The amount").parse("۱۲"), 1200);
  assert.equal(western("Dubai A ١٢٣٤٥"), "Dubai A 12345");
  assert.deepEqual(readItems("٤ صناديق عدة\n2 سلالم\n12 pcs Chairs\nسقالة"), [
    { quantity: 4, unit: "box", name: "عدة" }, { quantity: 2, unit: "pcs", name: "سلالم" }, { quantity: 12, unit: "pcs", name: "Chairs" }, { quantity: 1, unit: "pcs", name: "سقالة" },
  ]);
});
it("reads the daily report in Arabic, and leaves a task of the same words alone", () => {
  const says = (s: string) => readDone(ar, s).replace(/[\u2068\u2069\u200f]/g, "");
  assert.equal(says("New → Qualified"), "جديد ← مؤهل");
  assert.equal(says("Asked for a quotation (QT-0001)"), "طلب عرض سعر (QT-0001)");
  assert.equal(says("Wrote the site report for 2026-12-25"), "كتب تقرير الموقع ليوم 25 ديسمبر 2026");
  assert.equal(says("Took 3 sheets Oak veneer from stock"), "أخذ من المخزن: 3 لوح Oak veneer");
  assert.equal(says("Approved the safety paper for tiling and stone"), "وافق على ورقة السلامة: البلاط والحجر");
  assert.equal(says("Awarded RFQ-0001 although only 2 of the 3 quotes your studio asks for came in; a higher rate was chosen. Reason: Best date"), "أرسى RFQ-0001 رغم ما يلي: وصل من عروض الأسعار 2 والمطلوب 3؛ اختير سعر أعلى. السبب: Best date");
  assert.equal(says("Snag 4 needs more work: the paint runs"), "الملاحظة رقم 4 تحتاج إلى عمل إضافي: the paint runs");
  assert.equal(says("Something nobody knows"), "Something nobody knows");
  assert.equal(readDone(ENGLISH, "New → Qualified"), "New → Qualified");
  assert.equal(readable(ar, "Updated Villa 7"), "Updated Villa 7");
});
it("reads what a survey still misses, and what was typed wrong", () => {
  const room = { id: "r", name: "R", w: 4000, w2: null, d: 4000, d2: 4100, h: null, h2: null, doors: null, windows: null };
  for (const g of [...surveyGaps("f_and_b", {}, [room], []), ...surveyGaps("office", { access: "goods", power: "full", ac: "split", water: "stay", fire: "both" }, [], [])]) { assert.doesNotMatch(bare(gapIn(ar, g.what)).replace(/\u2069/g, ""), /[A-Za-z]/, g.what); assert.equal(gapIn(ENGLISH, g.what), g.what); }
  for (const v of ["abc", "99"]) assert.doesNotMatch(bare(readable(ar, readSize(v, "w") as string)), /[A-Za-z]/);
});
it("understands the usual requests in Arabic", () => {
  assert.equal(inEnglish("لخّص يومي"), "Brief me");
  assert.equal(inEnglish("ماذا بعد؟"), "What's next?");
  assert.equal(inEnglish("المشاريع"), "Jobs");
  assert.equal(inEnglish("ذكرني غداً الساعة ٤ أن أتصل بالدهان"), "Remind me to أتصل بالدهان tomorrow at 4");
  assert.equal(inEnglish("كم سعر البلاط"), null);
});
it("says how long ago", () => {
  const now = new Date("2026-12-20T10:00:00Z"), at = (min: number) => agoAr(new Date(now.getTime() - min * 60_000), now);
  assert.equal(at(0), "الآن"); assert.match(at(5), /5 دقائق/); assert.match(at(180), /3 ساعات/); assert.match(at(3 * 1440), /3 أيام/); assert.match(at(60 * 1440), /2026/);
});
it("keeps every blank, and leaves no English behind", () => {
  const blanks = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
  for (const [en, ar] of Object.entries(ARABIC)) {
    assert.deepEqual(blanks(ar), blanks(en), en);
    assert.match(ar.replace(/\{\w+\}/g, ""), /[\u0600-\u06ff]|^[ {}()%:·]*$/, en);
    assert.doesNotMatch(ar.replace(/\{\w+\}|PDF|JPG|PNG|WebP|https:\/\//g, ""), /[A-Za-z]/, en);
  }
});
it("speaks either language", () => {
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
it("has Arabic for how the company stands, whatever the numbers are", () => {
  for (const s of [...Object.values(DESKS), ...Object.values(coach.AREAS), ...Object.values(DEPTS).map((d) => d.label), ...Object.values(QUOTE_STATUS_LABEL), ...LOST_REASONS, ...Object.values(SEGMENTS).map((x) => x.label), "Whoever is free", "A manager", "Already with someone", "Asked, for today"]) has(s, "a list");
  for (const [, a, b] of read(`${APP}dashboard/setup.tsx`).matchAll(/title: "([^"]*)", what: "([^"]*)"/g)) { has(a, "setup.tsx"); has(b, "setup.tsx"); }
  const said = new Set<string>(), add = (...l: (string | null | undefined)[]) => l.forEach((x) => x && said.add(x));
  const sells = { targetAed: 100_000, wonAed: 0, quotes: 1, talks: 1, openLeads: 9, uncalled: 0, silent: 0 };
  const works = [0, 1, 4, 12].flatMap((open) => [0, 1, 3].filter((l) => l <= open).flatMap((late) => [0, 7].flatMap((before) => [0, 1].flatMap((now) => [null, 2].flatMap((others) => [0, 5].flatMap((dated) =>
    [null, sells, { ...sells, uncalled: 1 }, { ...sells, uncalled: 3, openLeads: 2 }, { ...sells, wonAed: 40_000, silent: 1 }, { ...sells, targetAed: null, silent: 2 }].map((x) => ({ open, late, before, now, others, dated, onTime: 1, first: late ? "Call Xx, a new lead" : null, sells: x }))))))));
  for (const w of works) { const v = coach.verdictOf(w, 0.8); add(v.label, v.why, v.help, v.ask); }
  for (const w of works) for (const people of [0, 2]) { const h = healthOf({ ...w, people, closed: false }); add(h.label, h.why); }
  const now = new Date("2026-06-20T12:00:00Z"), ago = (n: number) => new Date(now.getTime() - n * 86_400_000);
  const lead = { id: "a", name: "Xx", ownerId: null, stage: "new", budgetMaxAed: 9000, since: ago(5), called: false, last: null, planned: false }, quote = { id: "q", leadId: "z", number: "QT-0001", client: "Xx", status: "sent", sentAt: ago(9), at: ago(9), netFils: 100, ownerId: null, estimatorId: null, budgetMaxAed: null }, pay = { id: "p", leadId: "a", client: "Xx", name: "Yy", grossFils: 100, dueOn: "2026-06-01", invoiceNo: "INV-0001" };
  const moves = coach.movesFrom({ now, today: "2026-06-20", minutes: 15, minMarginPct: 20, leads: [lead, { ...lead, id: "b", since: ago(0.2) }, { ...lead, id: "c", stage: "design", since: ago(20) }], quotes: [quote, { ...quote, id: "r", status: "pricing" }], payments: [pay, { ...pay, id: "o", invoiceNo: null }], jobs: [{ id: "j", title: "Xx", late: true, blocker: null, progress: 20, planned: 40, valueAed: 1 }, { id: "k", title: "Xx", late: true, blocker: "Zz", progress: 20, planned: 40, valueAed: 1 }], margins: [{ leadId: "a", title: "Xx", contractFils: 1000, profitFils: 10, marginPct: 1.5, low: true }, { leadId: "b", title: "Xx", contractFils: 1000, profitFils: 10, marginPct: null, low: true }] });
  assert.equal(moves.length, 11);
  for (const m of moves) add(m.task, m.why);
  const rows = (group: string, won: number, lost: number, reason: string) => [...Array(won)].map(() => ({ group, won: true, valueAed: 9000, reason: null, rival: null })).concat([...Array(lost)].map(() => ({ group, won: false, valueAed: 0, reason, rival: "Rr" })) as never[]);
  for (const reason of LOST_REASONS) for (const wonFils of [0, 90_000_000]) for (const usualFils of [null, 5_000_000]) for (const outFils of [0, 900_000_000]) {
    const m = coach.marketOf([...rows("Restaurant or café", 5, 1, reason), ...rows("Start-up or small office", 1, 5, reason)]);
    for (const x of coach.adviceOf(m, coach.paceOf({ wonFils, targetFils: 100_000_000, day: "2026-06-20", outFils, winRate: 50, usualFils }))) add(x.say, x.why);
  }
  const person = (name: string, state: coach.Verdict["state"]) => ({ name, verdict: { state, label: "", why: "", help: null, ask: null } }), pace = coach.paceOf({ wonFils: 1, targetFils: 100, day: "2026-06-20", outFils: 0, winRate: null, usualFils: null });
  for (const people of [[], [person("Aa", "bad")], [person("Aa", "bad"), person("Bb", "bad"), person("Cc", "watch")], [person("Aa", "watch")], ["Aa", "Bb", "Cc", "Dd", "Ee"].map((n) => person(n, "watch"))]) for (const m of moves) for (const done of [1, 2]) for (const late of [0, 1]) add(...coach.companyText({ people, moves: [{ ...m, who: null }], given: { open: 1, late, done }, pace }));
  const day = new Date(), l = { stage: "new" as const, stageAt: day, assignedAt: null, createdAt: day, firstContactAt: null, owner: null }, q = (status: string) => ({ status, number: "QT-0001", updatedAt: day, readyAt: null, sentAt: null, decidedAt: null, createdAt: day, estimator: null }) as never;
  add(whoseMove(l, null)?.what);
  for (const stage of ["contacted", "survey", "design", "quoted"] as never[]) add(whoseMove({ ...l, stage }, null)?.what);
  for (const x of Object.keys(QUOTE_STATUS_LABEL)) add(whoseMove({ ...l, stage: "quoted", firstContactAt: day }, q(x))?.what);
  add(whoseMove({ ...l, stage: "won" }, null)?.what, whoseMove({ ...l, stage: "won" }, null, null, { name: "Deposit", dueOn: "2026-01-01", invoiced: true })?.what);
  for (const stage of Object.keys(STAGE_LABEL) as (keyof typeof STAGE_LABEL)[]) for (const days of [0, 1, 3]) { const h = habitText({ key: "", kind: "stage", stage, text: "Xx", days, call: false, times: 3, of: 4 }); add(h.seen, h.offer); }
  for (const every of ["week", "month"] as const) for (const next of ["2026-06-20", "2026-06-23"]) { const h = habitText({ key: "", kind: "repeat", text: "Xx", every, next, times: 3 }); add(h.seen, h.offer); }
  add("1 more is due later or without a date.", "2 more are due later or without a date.", "Given out this week: 1 done, 2 open.", "Given out this week: 1 done, 2 open, 1 late.", "1 of 6 people needs a look", "2 of 6 people need a look", "won of AED 5,000 this month, 1 day left", "1 quotation sent, 1 call or visit logged, 0 jobs won.", "Open quotations usually bring about AED 9,000 more.", "Fitwise did 3 steps by itself this week", "Given to Omar, you", "4 things to do first today", "3 closed leads", "1 job");
  assert.ok(said.size > 150, `only ${said.size}`);
  assert.deepEqual([...said].filter((s) => /[A-Za-z]/.test(bare(readable(ar, s)))), []);
  const says = (s: string) => readable(ar, s).replace(/[\u2068\u2069\u200f]/g, "").replace(/\u00a0/g, " ");
  assert.equal(says("Aa, Bb, Cc and 2 more"), "Aa, Bb, Cc and 2 more");
  assert.equal(says("Nobody is off track. Aa, Bb, Cc and 2 more need a look."), "لا أحد خارج المسار. بحاجة إلى متابعة: Aa، Bb، Cc وآخرون (2).");
  assert.equal(says("Most worth doing: collect INV-0001 from Xx, AED 45,000."), "الأهم الآن: تحصيل INV-0001 من Xx، AED 45,000.");
  assert.equal(says("From Omar: Call Xx, a new lead. Collect INV-0001 from Xx"), "من Omar: اتصل: Xx، عميل جديد. تحصيل INV-0001 من Xx");
  assert.ok(readable(ar, "You win 83% of them, 5 of 6").includes("\u206883%\u2069"));
});

it("shows work that is ready for a yes, and the assistant's answers, in Arabic", () => {
  for (const c of Object.values(CHIPS).flat()) assert.equal(inEnglish(ARABIC[c] ?? ""), c, `Under the box: ${c}`);
  const ideas = read("src/lib/idea-service.ts"), answers = read("src/lib/ask-service.ts");
  for (const s of [...after(ideas, "yes: "), ...after(ideas, "yes: [^,\"]*\\? \"[^\"]*\" : ")]) assert.ok(Object.hasOwn(ARABIC, s) || readMore(ar, s) !== s, s);
  const plainOnes = [...answers.matchAll(/(?:say|detail|yes|label): (?:[^"`,{]*\? )?"([^"]+)"(?: : "([^"]+)")?/g), ...answers.matchAll(/(?:ok|error): (?:[^"`,{]*\? )?"([^"]+)"/g)].flatMap((m) => [m[1], m[2]]).filter((s): s is string => !!s);
  assert.ok(plainOnes.length > 60, `${plainOnes.length} found`);
  const said = [...plainOnes, "Take 24 pcs Soft-close hinge from your store", "For Meadow Villa. All of it is on the shelf, so nothing has to be bought.", ...Object.values(DEPTS).flatMap((d) => [`Let Fitwise do the routine steps in ${d.label}`, `You and your team said yes 7 times in 30 days. ${d.routine.join(". ")}. Money and anything a client sees still waits for you.`]), ...Object.values(STAGE_LABEL).map((s) => `Meadow Villa is in ${s}`), ..."Order from Al Noor for AED 12,000|PO-0012 for Meadow Villa, before VAT. It needs a manager's approval.|Accept Al Noor's bill of AED 12,000|INV-77 matches the order and what arrived.|Offer Meadow AED 120,000|Q-0012 leaves you 12.5%, or AED 15,000. That is below your minimum. 2 lines have no cost yet.|Q-0012 leaves you 12.5%, or AED 15,000. That is below your minimum. 1 line has no cost yet.|Give Omar 5 Jan 2027 off|Give Omar 5 Jan 2027 to 7 Jan 2027 off|Priya stands in and gets the work due in those days. Sara and Omar is away then too, with the same job.|Nobody stands in yet. Open it to choose someone.|Approve AED 120 that Omar spent|Taxi, for the office, 5 Jan 2027. There is no receipt yet.|Taxi, Meadow Villa, 5 Jan 2027. The receipt is there.|Credit Meadow AED 5,000 before VAT|The contract of Villa is now less than what you invoiced. The credit note is for INV-0004, which is paid, so this money goes back to them. It can't be changed afterwards.|The contract of Villa is now less than what you invoiced. The credit note is for INV-0004, which isn't paid yet. It can't be changed afterwards.|Invoice Meadow for AED 12,000|Deposit, was due 5 Jan 2027. The amount can't be changed afterwards. Their billing details miss the VAT number, or a tick that they have none, so add that first.|Deposit, due 5 Jan 2027. The amount can't be changed afterwards. Their billing details miss the address, so add that first.|Give Meadow to Omar|Nobody looks after this lead. Omar has the fewest open leads, 3.|Make the site programme for Villa|The job is won, but no dates are set. You can change every step afterwards.|Draft the safety papers for Villa|Work starts on 5 Jan 2027, and the building usually asks for them. You check and approve each one.|Work has started, and the building usually asks for them. You check and approve each one.|Tell the client about 3 days lost: Tiles late|The last day for a notice is 5 Jan 2027. It goes on the client's page, for them to agree.|Make the first design options for Villa|Two or three, within the budget, from your own catalogue. The client sees nothing until you share them.|Make a first draft of Q-0012 for Meadow|From the brief, the size and your own prices. You check every line before anyone else sees a number.|Ask Al Noor for a pass, out on 5 Jan 2027|Ask Al Noor and Gulf Tiles to price Oak and Tiles|Ask Al Noor, Gulf and Emirates to price Oak, Tiles and 3 more|For Villa. It has to be ordered by 5 Jan 2027 to arrive in time. You have only 1 supplier for this; your studio asks for 3 quotes. Then send each one their link.|Ask for better prices on Joinery, to save up to AED 12,000|3 prices above what you paid before, your budget or another quote. For example Oak: AED 120.00 from Al Noor, ask AED 100.00. Then send each supplier their link.|Buy Joinery from Al Noor for AED 12,000|Lowest price for every item. Asking brought prices down by AED 2,000. This makes a draft order.|Oak: AED 12.00 more than the lowest: Gulf has no record with you yet. This makes 2 draft orders.|Send PO-0012 on its way: Al Noor, AED 12,000|For Villa. Within your limits it is approved at once. Above them a manager is asked first.|Move 2 late tasks from Omar to Priya|“Call the painter” and “Order tiles”. Omar has 4 late, Priya none.|Ask Omar about Villa|It is held up: The lift is out. The message: “Villa is held up: The lift is out. What do you need from me to clear it?”|It is 3 days late, at Tiling. The message: “Villa is late. When will it be done?”|Ask Omar for Q-0012|Meadow needs the price today. The message: “Can it be ready today?”|Meadow has been waiting since 5 Jan 2027. The message: “Can it be ready today?”|Waiting 5 h · up to AED 120,000|Nobody owns this lead yet|INV 2207: Billed AED 500.00 ahead of goods accepted on site|INV 2207: No invoice file attached to the order|INV 2207: VAT should be AED 5.00 (5%), not AED 6.00|INV 2207: Trade licence had expired on 5 Jan 2027|For 3 d. Call or pass it on|PO-0012: Tiling was due 5 Jan 2027, 20% done|Remind Omar, Priya now?|3 things you gave to others.|Meadow is already in Quoted.|Meadow goes to Quoted|It is in New now.|Ask Omar for this week's report?|2 tasks given out, 1 late. I keep asking for them.|Give out 3 tasks?|To Omar, you. I follow up until each is done.|2 of your 5 things are late.|Nothing is waiting for your yes for Meadow.|3 trips planned, 1 gate pass open|GP-0012, in on 5 Jan 2027|3 of 9 closed leads lost in a year. You win most with villas, 40%.|4 things waiting, 1 of them late.|AED 12,000 to come from clients|Came 5 h ago|3 tasks given to Omar, Priya. I'll follow up.|Asked 3 people. From now on every Friday.|2 people reminded.|Sent to Omar.|On Omar's list, for 5 Jan 2027 at 4 pm|On your list, for today|AED 120.00 for taxi|For the office, paid by you today. Add the photo of the receipt afterwards.|On the job of Villa, paid by you today. Add the photo of the receipt afterwards.|Ask for 5 Jan 2027 off?|Take 5 Jan 2027 to 7 Jan 2027 off?|To Omar, about Villa|To everyone in the team|A note on Villa|Call again in 3 days|Ideas for an office|5 done this week|2 the week before|4 waiting|2 late|AED 5,000 of AED 10,000|7, and 2 quotations sent|Due 5 Jan 2027, reminded 2 times|Needs the driver, the plate|3 of 5 people need a look|1 of 5 people needs a look|3 departments need a look|50% done, 70% planned|AED 12.00 a sheet, from Gulf|Oak, 5 Jan 2027. The lowest was AED 9.00, from Gulf.|Oak, 5 Jan 2027. That is the lowest you have paid.|3 items like that|Held up: The lift|Now: Tiling|Next: Call Omar|I'll remind you today at 4 pm.|On your list for today.|On your list for 5 Jan 2027.|Done. It comes back every Sunday.|Done. It comes back every month, on day 5.|On your list every Monday, starting 5 Jan 2027|On your list every month, on day 5, starting today|Why did Villa say no?|Well done. What is Villa worth?|It is in New now.|Your role can't do that".split("|")];
  assert.match(readMore(ar, "Asha: needs a push"), new RegExp(`Asha.*: ${ARABIC["Needs a push"]}$`));
  assert.match(readMore(ar, "Khalid: behind the target"), /هدف/);
  for (const d of Object.values(DEPTS)) said.push(d.what, `${d.routine.join(". ")}. Money, and anything a client sees, still waits for a yes.`);
  said.push(..."1 step in 30 days|3 steps in 30 days|Fitwise runs the routine in 2 of 6 departments|Saved. 1 open thing handed over. Fitwise did 3 steps just now.|On. Fitwise did 1 step just now.|On. It looks every ten minutes.|Off. The routine steps wait for a yes again.|Check deliveries|Site meeting|Send the VAT papers|Order samples|Only people who sell have a target|Nobody else in your team may do this work".split("|"));
  for (const s of Object.values(ROLE_DESCRIPTIONS)) assert.ok(Object.hasOwn(ARABIC, s), s);
  said.push("December 2026", DEMO_LIMIT, ..."1 person in Oak|12 people in Oak|In 12 months: 1 job won, AED 5,000|In 12 months: 3 jobs won, AED 5,000, 40% of finished leads|Saved for December 2026|Shared between 1 person|Shared between 3 people|Your target for May 2027 is set|Check the calls. Use whole numbers|The kinds of customers add up to AED 5,000, more than the total|Invitation created for a@b.ae. Copy the link and send it to them.|Omar has left the team. 3 open things were handed to colleagues.|Omar has left the team. Nothing was open.|Commission can be 0 to 20%|Enter a percentage, like 2 or 1.5|Send this link to them only. It works once, for 24 hours.".split("|"));
  const swallowed = [...new Set(said)].filter((s) => /\u2068[^\u2069]*(?:[.?!] [A-Z]| · )/.test(readMore(ar, s).replace(/«[^»]*»/g, "")));
  assert.match(readMore(ar, "For Villa. It has to be ordered by 5 Jan 2027 to arrive in time."), /^\u200fلمشروع/);
  assert.deepEqual(swallowed.map((s) => `${s} => ${readMore(ar, s)}`), []);
  assert.deepEqual([...new Set(said)].filter((s) => /[A-Za-z]/.test(bare(readMore(ar, s)))).map((s) => `${s} => ${readMore(ar, s)}`), []);
});

it("reads the notes of the follow-up plan in Arabic", () => {
  for (const x of Object.values(PLANS).flat()) {
    const note = `${x.say}.${x.message ? ` The message "${messageInfo(x.message).label}" is ready on the lead.` : ""}`;
    assert.doesNotMatch(readable(ar, note), /[A-Za-z]{3}/, note);
  }
});

it("has Arabic for everything about a quotation", () => {
  const list = [...Object.values(QUOTE_STATUS_LABEL), ...Object.values(SETS).map((s) => s.label), "Quantity", "Unit", "Cost (AED)", "Price (AED)", ...after(read(`${APP}quotes/page.tsx`).split("const COLUMNS")[1].split("];")[0], "\\["), ...after(read(`${APP}quotes/[id]/talk.tsx`).split("const SAYS")[1].split("}")[0], ":"), ...siteRisks({ state: "strip", access: "stairs", power: "full", water: "move", hours: "night", duct: "make" }).map((r) => r.why), ...siteRisks({ state: "lived", access: "lift", power: "unsure", hours: "day" }).map((r) => r.why), ...suggestRisk(null).why];
  for (const s of list.filter((x) => !/^[a-z]/.test(x))) has(s, "a quotation");
  const acts = read("src/app/actions/studio.ts").split("// The client's side")[0];
  for (const s of [...after(acts, "(?:save|required|ProcurementError|refine|int|min|max|positive|error)\\((?:[^\")]*, )?"), ...after(acts, "(?:error|agreed|manager|refused):"), ...after(acts, "(?:\\?|:)").filter((x) => /^[A-Z]/.test(x))]) has(s, "actions/studio.ts");
  const services = read("src/lib/studio-service.ts").split("// The client's side")[0].split("export async function startPlan")[0].replaceAll("This link isn't valid", "") + read("src/lib/estimate-service.ts") + read("src/lib/negotiation-service.ts").split("export async function teamWrites")[1];
  for (const s of after(services, "fail\\(")) if (!/^($|This quotation has expired|The studio changed|The price has changed|This quotation is no longer)/.test(s)) has(s, "a service");
});
it("explains the draft of a quotation in Arabic", () => {
  const site = { measured: true, scope: "full_fit_out", type: "office", sqm: 120.5, wallSqm: 300, desks: 12, pieces: 40, weeks: 8, strip: true };
  const why = ["office", "f_and_b", "villa"].flatMap((type) => ["full_fit_out", "furniture", "design_only", "renovation"].flatMap((scope) => [true, false].flatMap((measured) => worksFor({ ...site, type, scope, measured, wallSqm: measured ? 300 : null } as never).map((w) => w.why))));
  const base = { brief: "Oak and marble. Phase 1 only", type: "office", scope: "full_fit_out", measured: false, sqm: 120, netFils: 90_000_000, budgetAed: 500_000, perSqm: 1, wants: [], missing: ["paint", "lights"], marginPct: 5, minPct: 20 };
  const points = [base, { ...base, netFils: 1_000_000, perSqm: 9_000_000 }].flatMap((b) => openPoints(b as never));
  assert.ok(why.length > 40 && points.length > 14, `${why.length} ${points.length}`);
  const all = [...why, ...points, "From the brief: workstations, 12 people", "A measured room: meeting table, 8 people", "In 3 of your 5 similar jobs, about this much for the size. Cost from your last order with Oak", "The price is AED 5,000 before VAT already", "They offered AED 4,000. That is more than this.", "QT-0004 is already open for this lead", "The price must be an amount in AED"];
  assert.deepEqual([...new Set(all)].map((s) => `${s} => ${bare(readable(ar, s))}`).filter((s) => /[A-Za-z]{2}/.test(s.split(" => ")[1].replace(/oak|marble|Phase 1 only|paint|lights|or|and|AED|QT/gi, ""))), []);
});

it("has Arabic for the whole list of works, and the notes it leaves", () => {
  const said = new Set<string>([...Object.values(PLACES), ...Object.values(AUTHORITIES).map((a) => a.label), ...FACT_KEYS.flatMap((k) => [fact(k).label, fact(k).unit, fact(k).get]), CHECKED]);
  for (const kind of KIND_KEYS) for (const authority of AUTHORITY_KEYS) for (const strip of [true, false]) for (const sqft of [600, 9_000, 200_000]) for (const l of linesFor({ kind, authority, strip, furniture: true }, { sqft }, {})) for (const x of [l.name, l.section, l.how, l.unit]) said.add(x);
  assert.ok(said.size > 250, `only ${said.size}`);
  for (const s of said) if (s) has(s, "the list of works");
  const service = read("src/lib/boq-service.ts");
  for (const s of [...after(service, "fail\\("), ...after(service, "from(?: =|:)"), ...after(service, "quote\\.weeks \\?")]) has(s, "boq-service.ts");
  const notes = ["Counted by hand", "Carpet share, with 5% for cutting. Assumed: floor area, closed rooms. Guide price from the ready-made library", "Find out first: floor area, ceiling height. Until then 40% of this price rests on assumptions.", "1 row uses guide prices from the ready-made library. Put your own rates in the catalogue.", "12 rows use guide prices from the ready-made library. Put your own rates in the catalogue.", "1 row has no rate and was left out: Track lights. Type the rates in the list of works.", "8 rows have no rate and were left out: Track lights; Wall tiles, and 6 more. Type the rates in the list of works.", "2 rows have no rate and were left out: Track lights; Wall tiles. Type the rates in the list of works.", "1 other line stayed on the quotation. Check that nothing is in twice.", "3 other lines stayed on the quotation. Check that nothing is in twice.", "The rate for wall tiles has changed. Reload the page.", "Floor area can be up to 500,000", "One on the escape route. Check the approved drawing. Assumed: closed rooms"];
  assert.deepEqual(notes.map((s) => `${s} => ${bare(readable(ar, s))}`).filter((s) => /[A-Za-z]{2}/.test(s.split(" => ")[1])), []);
});

it("has Arabic for the accounts, the bank and the bill audit", () => {
  for (const s of [...Object.values(LABELS), ...E_INVOICING.map((x) => x.who), ...after(read("src/lib/ledger.ts"), "\\[codes\\.code[^,]*,"), ...after(read("src/lib/ledger.ts"), "codes\\.codeMaterials,"), ...after(read("src/lib/xlsx.ts") + read("src/components/read-sheets.ts") + read(`${APP}accounts/bank/reader.tsx`), "SheetError\\("), ...after(read("src/lib/bank-service.ts"), "fail\\("), ...after(read("src/lib/ally-service.ts").split("export async function payReward")[1], "fail\\("), ...after(read("src/app/actions/bank.ts"), "return "), "No connection. What you typed is still here. Check your signal and press again."]) has(s, "the accounts");
  const bill = { id: "a", invoiceNo: "INV-0042", invoicedOn: "2026-01-02", dueOn: "2026-02-01", netFils: 900_000, vatFils: 1_000, status: "approved" as const, poId: "p", createdAt: new Date(5), createdById: "u", decidedById: "u" };
  const seen = (others: (typeof bill)[], order = 500_000) => auditBill({ bill, po: { netFils: order, subtotalFils: order, advancePct: 0, vatPct: 5, approvedOn: "2026-01-05" }, supplier: { trn: null, licenceExpiry: "2025-12-01" }, acceptedFils: 100_000, hasScan: false, others, today: "2026-03-01" });
  const findings = [...seen([{ ...bill, id: "b", invoiceNo: "inv 42" }]), ...seen([{ ...bill, id: "b", invoiceNo: "INV-0077" }], 5_000_000)];
  assert.equal(new Set(findings.map((f) => f.code)).size, 11);
  const empty = { kind: "company" as const, name: "", address: "", emirate: null, trn: null, noTrn: false };
  const missing = [empty, { ...empty, name: "Oak" }, { ...empty, name: "Oak", address: "x" }, { ...empty, name: "Oak", address: "x", emirate: "Dubai" as const }].map((b) => `Missing: ${billProblem(b)}`);
  const all = [...findings.map((f) => f.text), ...missing, ..."1 unpaid invoice|3 unpaid invoices|1 unpaid bill|3 unpaid bills|1 bill, 0 with a note|5 bills, 2 with a note|The latest 1 line|The latest 9 lines|Take out 1 line? For when you added the wrong file. You can add the statement again.|Take out 9 lines? For when you added the wrong file. You can add the statement again.|12 new lines added. 1 line we had already. 3 lines matched what you had marked as paid.|Nothing new in this statement.|2 lines taken out|INV-0001 marked as paid|INV-0001, INV-0002 marked as paid|Add up to 2000 lines at a time|This comes to AED 5,000.00 more than this line|This comes to AED 5,000.00 less than this line|1 client to complete before the next invoice goes out.|4 clients to complete before the next invoice goes out.|Bill INV-7|Payment INV-7|Spent: Taxi|Paid: Taxi".split("|")];
  assert.deepEqual([...new Set(all)].map((s) => `${s} => ${bare(readable(ar, s))}`).filter((s) => /[A-Za-z]{2}/.test(s.split(" => ")[1])), []);
});

it("answers questions about the company's figures in Arabic", () => {
  const service = read("src/lib/facts-service.ts");
  const fixed = [...service.matchAll(/(?:say|label): "([^"]+)"/g), ...service.matchAll(/[?:] "([A-Z][^"]{3,}\.) ?"/g), ...service.matchAll(/\b(?:money|profit|buying|stock): "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(fixed.length > 50, `${fixed.length} found`);
  const said = [...fixed, ..."The studio's money is with your accountant and your manager.|Profit is something only your manager sees.|What buying saved is on your manager's page.|1 of 2 clients opened the quotation|Opened 11 min ago|Not opened yet|No quotation has gone to Sample client 4, Mudon yet.|No, Studio Retail, City Walk hasn't opened QT-0004 yet|It was sent 11 min ago.|Yes, Hills Villa, Dubai Hills opened QT-0005 11 min ago|No quotation runs out in the next 7 days.|Start with Hills Villa, AED 119,745|They have opened it, so they know the price.|Sent 11 min ago, opened 11 min ago|Sent 11 min ago, not opened|No quotation is with a client.|It has waited the longest.|Pricing is with your estimators.|Noor Residence is the biggest, up to AED 1,400,000|Meadow Villa, AED 900,000|By the value of the jobs they gave us, before VAT.|AED 900,000, 1 job|Only a manager compares the salespeople.|Call Noor Residence first|1 new lead nobody called yet, and 2 leads quiet for a week or more.|New, waiting since 5 h ago|Last heard from us 14 d ago|No site visit today, 1 tomorrow|No job to hand over this month, 1 running late|13 Mar 2027, 19% done, 2 days late|13 Mar 2027, 38% done|Sample client 4, Mudon was handed over 7 Oct 2026|Tower Pantry, DIFC isn't a running job yet.|Meadow Villa, The Meadows is at risk of being late|38% done, 36% planned. The plan ends 4 Mar 2027, and the handover is 13 Mar 2027.|First fix: partitions and MEP|Harbour Office, Jebel Ali Free Zone is 2 days late|19% done, 24% planned. The plan ends 1 Mar 2027, and the handover is 13 Mar 2027. With 2 days lost, it can be later than that.|1 thing holds a site up|Nothing is written down that holds Sample client 4, Mudon up.|1 thing holds Meadow Villa, The Meadows up|2 snags open, 1 fixed and to check|Meadow Villa, The Meadows, Imran, due 29 Dec 2026|No snag is open at Sample client 4, Mudon.|Client payments are with your accountant.|Sample client 4, Mudon has no payment plan yet.|Sample client 1, Mirdif has paid AED 401,856 of AED 502,320|Nothing is late.|AED 100,464, not invoiced yet, due 3 Jan 2027|AED 340,200 is late.|AED 340,200, invoice INV-0002, was due 22 Dec 2026|AED 170,100, not invoiced yet, due 28 Feb 2027|AED 47,250, not invoiced yet, due 4 Mar 2027|AED 159,600, not invoiced yet, due 31 Dec 2026|Buying is with your procurement team.|1 thing running low|18 pcs left, order at 40|Yes, 60 kinds are in stock|AED 155/pcs, 13 in stock|AED 135/sqm, 240 in stock|2 approvals with the authorities, 1 sent back|Sent back with changes|Not started|Being prepared|No approval is open.|1 approval with the authorities, none sent back|1 approval with the authorities, 1 sent back|No approvals with the authorities, none sent back|No survey is ready for design, 1 still open|Still open|Start with Cove Café|No finished survey yet, so check the sizes first, and it has waited the longest.|No survey yet, waiting since 5 d ago|Only a manager sees what Fitwise does by itself.|Which client do you mean?|Sample client 4, Mudon is handed over.|I can't show you that one.|3 things missing for Meadow Villa, The Meadows|Next: Fire systems tested|AED 340,200 is late|1 thing missing for Harbour Office, Jebel Ali Free Zone|Next: Fire and life safety drawings|You earned AED 2,280 this month|1.5% of what clients paid. What you won this month brings AED 19,200 more as they pay.|Everyone is there today.|1 time off coming up.|9 Jan 2027 to 15 Jan 2027|Leads are with your sales team.|Sales results are with your sales team.|No site visit today, none tomorrow|Tower Pantry, DIFC has no site programme yet, so I can't say.|No order is late.|7 orders on the way.|2 deliveries today, none tomorrow|6 orders due within 7 days, late ones included.|28 Dec 2026, Meadow Villa, The Meadows|1 Jan 2027, Harbour Office, Jebel Ali Free Zone|2 answers still to come from suppliers|0 of 2 answered, due 1 Jan 2027|Sample Stone Works, 96 out of 100|1 of 1 order on time. Everything was accepted. 1 bill, all matched. 0 suppliers preferred, 1 to be careful with.|96 out of 100, good, 1 of 1 order on time|74 out of 100, new, 2 of 2 bills didn't match|48 out of 100, avoid, 100% of the goods were turned down|The steps and their days|Your role has no sales commission.|PO-0009 from Sample Tiles Co: due 1 Jan 2027|Due 1 Jan 2027, Harbour Office, Jebel Ali Free Zone|Due 9 Jan 2027, a part is here, Meadow Villa, The Meadows|Not ordered yet, Harbour Office, Jebel Ali Free Zone|Stock is with your procurement team.|We owe suppliers AED 40,656|None of it is late. Nothing is due in the next 7 days.|AED 20,328, due 27 Jan 2027|2 invoices to send, AED 260,064|AED 159,600, due 31 Dec 2026|AED 100,464, due 3 Jan 2027|AED 499,800 is due from clients by the end of this month|AED 220,500 came in already this month. AED 340,200 of what is due is late, so call them first. No supplier bill is due in the same time.|AED 340,200, was due 22 Dec 2026|About AED 41,255 VAT to pay so far|Since 1 Oct 2026: AED 42,900 on invoices to clients, less AED 1,645 on approved supplier bills and spending. Other costs aren't in it, and your own VAT period can differ, so your accountant has the last word.|Your jobs are heading for AED 320,000 profit|25% of AED 1,280,000 in contracts. That is over the whole jobs, not for one month, and before rent and salaries.|AED 50,000, 13.2%|Buying for Sample client 4, Mudon hasn't started, so there is no forecast yet.|Meadow Villa, The Meadows is heading for AED 270,000 profit|30% of AED 900,000. Your minimum is 20%.|13.2% of AED 380,000. That is AED 26,000 short of your minimum of 20%.|No job loses money, none over the budget|1 job is below your minimum margin of 20%.|AED 3,320 saved by asking suppliers this month|AED 3,320 in all.|2 quotations to price, 1 to approve|1 draft is ready to check.|To approve, needed 29 Dec 2026|Being priced, needed 30 Dec 2026|Draft ready to check, needed 31 Dec 2026|Nothing waits for a price.|1 quotation to price|Sara sold the most this month, AED 1,280,000|AED 1,280,000 of AED 1,500,000|I did 4 steps by myself in 7 days|11 min ago|No commission is set for you yet.|Your manager sets it on the team page.|Nobody has been left waiting. Every lead heard from you this week.|No job to hand over this month, none running late|Nothing is written down that holds a site up.|No snag is open.|No survey is ready for design, none still open".split("|")];
  const names = /Meadow Villa|The Meadows|Harbour Office|AED|INV-\d+|QT-\d+|PO-\d+/g;
  assert.deepEqual(said.filter((s) => /[A-Za-z]{2}/.test(bare(readAnswer(ar, s)).replace(names, ""))).map((s) => `${s} => ${readAnswer(ar, s)}`), []);
  assert.match(readAnswer(ar, "Meadow Villa: Waiting for the building's gate pass"), /بانتظار \u2068the building's gate pass\u2069$/, "what people typed stays word for word");
  assert.equal(readAnswer(ENGLISH, "No order is late."), "No order is late.");
});

it("says what salaries need in Arabic", () => {
  for (const s of [...Object.values(PAY_SAYS), ...after(read("src/lib/pay-service.ts"), "fail\\("), ...after(read("src/lib/pay-service.ts"), "note:"), ...["fail\\(", "note:"].flatMap((w) => after(read("src/lib/company-tax-service.ts"), w)), ...after(read("src/app/actions/pay.ts"), "save\\(")]) has(s, "salaries");
  for (const s of ["File the corporate tax return for the year to 31 Dec 2026", "Other costs must be an amount in AED", "Check the salaries for December 2026", "Approve the salaries for December 2026", "Pay the salaries for December 2026", "Your payslip for December 2026 is ready", "12% more than last month", "12% less than last month", "Paid for 10 of 31 days", "1.5 unpaid days", "1 unpaid day", "2 days without pay on the time off list", "First salary here", "Many extra hours", "The basic pay must be an amount in AED", "Enter a valid first day"]) assert.doesNotMatch(readable(ar, s), /[A-Za-z]{2}/, `${s} => ${readable(ar, s)}`);
});
