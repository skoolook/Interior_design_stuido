/** The pre-filled bill of quantities of one quotation, priced with the studio's own rates. */
import "server-only";
import { and, eq, gt, isNull, notInArray, or } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { boqRates, leads, products, quotationLines, quotations } from "@/db/schema";
import { make, pick } from "./automation-service";
import { DOES } from "./automations";
import { AUTHORITIES, AUTHORITY_KEYS, KINDS, ROWS, fact, kindOf, linesFor, ratesFor, surety, type Authority, type BoqNote, type FactKey, type Given, type Hints, type Job, type Rate } from "./boq";
import { WORKS, readBrief, type DraftNote } from "./estimate";
import { FAMILIES } from "./library-build";
import { libraryProducts } from "./library-full";
import { today, addDays, plural } from "./procurement";
import { fail, need, type Actor } from "./procurement-service";
import { USUAL_EXCLUSIONS } from "./proposal";
import { EDITABLE } from "./quotes";
import { levelFor, segmentOf } from "./segments";
import { linesOf, lockQuote, log, notify, touch } from "./studio-service";
import { areaOf, sure, type SurveyKind } from "./survey";
import { measured, surveyOf, type Survey } from "./survey-service";

type Lead = typeof leads.$inferSelect;
type Quote = typeof quotations.$inferSelect;
const of = (m2: number) => Math.round(m2 / 0.092903);

/** What the lead, the brief and the survey already say. */
export function hintsFrom(lead: Pick<Lead, "areaSqft" | "timelineWeeks" | "notes" | "projectType" | "scope">, quote: Pick<Quote, "brief" | "weeks">, survey: Survey | null): Hints {
  const h: Hints = {};
  if (lead.areaSqft) h.sqft = { n: lead.areaSqft, from: "From the lead, not measured", sure: false };
  const weeks = quote.weeks ?? lead.timelineWeeks;
  if (weeks) h.weeks = { n: weeks, from: quote.weeks ? "From this quotation" : "From the lead", sure: false };
  const said = readBrief(quote.brief ?? lead.notes, lead.projectType);
  const people = said.filter((w) => w.key === "desks").reduce((n, w) => n + (w.n.people ?? 0) * w.many, 0);
  if (people) h.people = { n: people, from: "From the brief", sure: true };
  const rooms = survey ? measured(survey) : [];
  const whole = rooms.reduce((n, r) => n + areaOf(r)!, 0);
  // A few measured rooms of a large place say nothing about the rest.
  if (survey && rooms.length && rooms.length === survey.rooms.length && (survey.doneAt || (lead.areaSqft && of(whole) >= lead.areaSqft * 0.7))) {
    const from = "Measured on site";
    h.sqft = { n: of(whole), from, sure: true };
    h.ceil = { n: Math.round(rooms.reduce((n, r) => n + areaOf(r)! * sure(r.h, r.h2)!, 0) / whole / 10) / 100, from, sure: true };
    h.walls = { n: Math.round(rooms.reduce((n, r) => n + Math.max(0, (2 * (r.w! + r.d!) * r.h!) / 1e6 - (r.doors ?? 0) * 1.9 - (r.windows ?? 0) * 1.8), 0)), from, sure: true };
    // The rooms there now are not always the rooms of the new layout.
    const many = (...kinds: SurveyKind[]) => rooms.filter((r) => (kinds as string[]).includes(r.kind)).length;
    const found: [FactKey, number][] = [["rooms", many("cabin", "consult", "treatment", "classroom", "training", "bedroom", "kids", "guest", "study", "prayer", "majlis")], ["meet", many("meeting")], ["wc", many("washroom", "bathroom")], ["store", many("store")]];
    for (const [k, n] of found) if (n) h[k] = { n, from: "Rooms in the survey. Check the new layout", sure: false };
  }
  return h;
}

function authorityOf(lead: Pick<Lead, "community" | "building" | "notes">, text: string | null): Authority {
  const where = [lead.community, lead.building, lead.notes, text].filter(Boolean).join(" ");
  if (/jafza|jebel ali free|trakhees|palm jumeirah|dp world/i.test(where)) return "trakhees";
  if (/internet city|media city|knowledge park|design district|\bd3\b|tecom|studio city|production city|science park/i.test(where)) return "dda";
  if (/abu dhabi|ajman|ras al khaimah|\brak\b|fujairah|umm al quwain|al ain|riyadh|jeddah|doha|bahrain|kuwait|muscat|\bjlt\b|lake towers|\bdmcc\b|\bdifc\b|dubai south/i.test(where)) return "other";
  return AUTHORITY_KEYS.find((k) => k !== "other" && AUTHORITIES[k].words.test(where)) ?? "dm";
}

/** The cost of every product of the ready-made library. A studio that changed one has made it its own. */
let shelf: Map<string, number> | null = null;
const library = () => (shelf ??= new Map([...libraryProducts(0)].map((p) => [p.code, p.costFils])));
const PARTS = [...new Set(ROWS.flatMap((r) => (r.parts ?? []).flat()))];
const ABOUT = FAMILIES.map((f) => f.about);

async function ratesOf(studioId: string, level: Parameters<typeof ratesFor>[3]) {
  const cols = { id: products.id, code: products.code, name: products.name, spec: products.spec, trade: products.trade, labour: products.labour, unit: products.unit, costFils: products.costFils, priceFils: products.priceFils };
  const [rows, kept] = await Promise.all([
    // The library's own families are tens of thousands of rows, and are recognised by their text.
    db.select(cols).from(products).where(and(eq(products.studioId, studioId), products.active, gt(products.priceFils, 0), or(isNull(products.description), notInArray(products.description, ABOUT), inArray(products.code, PARTS)))).orderBy(products.code),
    db.select().from(boqRates).where(eq(boqRates.studioId, studioId)),
  ]);
  const shipped = library();
  const byId = new Map(rows.map((r) => [r.id, r]));
  const rates = ratesFor(rows.filter((r) => shipped.get(r.code) !== r.costFils), rows.filter((r) => PARTS.includes(r.code)), Object.fromEntries(kept.map((k) => [k.key, k.productId])), level);
  return { rates, byId };
}

/** Everything the page needs. Null when this quotation can't be priced any more, or not by this person. */
export async function boqFor(actor: Actor, id: string) {
  need(actor, "price_quotes");
  const [row] = await db.select({ q: quotations, lead: leads }).from(quotations).innerJoin(leads, eq(leads.id, quotations.leadId)).where(and(eq(quotations.id, id), eq(quotations.studioId, actor.studioId)));
  if (!row || !EDITABLE.includes(row.q.status)) return null;
  const { q, lead } = row;
  const [survey, { rates, byId }, lines] = await Promise.all([surveyOf(lead.id), ratesOf(actor.studioId, levelFor(lead)), db.select().from(quotationLines).where(eq(quotationLines.quotationId, id))]);
  const segment = segmentOf(lead);
  // An untouched first draft gives way: its works would be in twice.
  const stays = lines.filter((l) => !l.boqKey && !gives(q, l));
  const start: Pick<BoqNote, "given" | "counted" | "left"> & Job = q.boq ?? { kind: kindOf(lead.projectType, segment), authority: authorityOf(lead, q.brief), strip: survey?.answers.state === "strip" || lead.scope === "renovation", furniture: !stays.some((l) => l.trade === "furniture"), given: {}, counted: {}, left: [] };
  // The rates on the quotation now, so opening the list again changes nothing by itself.
  const picked = Object.fromEntries([...Map.groupBy(lines.filter((l) => l.boqKey).sort((a, b) => a.position - b.position), (l) => l.boqKey!)].flatMap(([key, same]) => { const ids = same.map((l) => l.productId).join(); return rates[key]?.some((r) => r.ids.join() === ids) ? [[key, ids]] : []; }));
  return { quote: q, lead, segment, hints: hintsFrom(lead, q, survey), rates, byId, start, picked, again: lines.some((l) => l.boqKey), stays: stays.length };
}
const gives = (q: Pick<Quote, "status" | "draft">, l: { room: string | null }) => q.status === "requested" && !!q.draft && l.room === WORKS;

export type BoqInput = Job & { given: Given; counted: Record<string, number>; left: string[]; /** The rate chosen in place of the first one, as its product ids. */ picks: Record<string, string>; /** A rate typed for a row that had none. */ typed: Record<string, { costFils: number; priceFils: number }>; ask: boolean };

/** Puts the list on the quotation. Rows it put there before are replaced; every other line stays. */
export async function addBoq(actor: Actor, id: string, seen: string, input: BoqInput) {
  need(actor, "price_quotes");
  const data = await boqFor(actor, id);
  if (!data) fail("This quotation can't be edited any more. Make a new version instead.");
  const { hints, lead } = data;
  const job: Job = { kind: input.kind, authority: input.authority, strip: input.strip, furniture: input.furniture };
  const all = linesFor(job, input.given, hints);
  if (!all.length) fail("Fill in the floor area first");
  const wanted = all.filter((l) => !input.left.includes(l.key)).map((l) => ({ ...l, counted: input.counted[l.key] != null, quantity: input.counted[l.key] ?? l.quantity })).filter((l) => l.quantity > 0);
  const { byId } = data;
  return db.transaction(async (tx) => {
    const { quote } = await lockQuote(tx, actor, id);
    if (!EDITABLE.includes(quote.status)) fail("This quotation can't be edited any more. Make a new version instead.");
    if (quote.updatedAt.toISOString() !== seen) fail("Someone else changed this quotation. Reload the page to see their version.");
    const none: string[] = [];
    const made: (Omit<typeof quotationLines.$inferInsert, "quotationId" | "position"> & { why: string })[] = [];
    const priced: Parameters<typeof surety>[0] = [];
    for (const l of wanted) {
      const row = ROWS.find((r) => r.key === l.key)!;
      const why = `${l.counted ? "Counted by hand" : l.how}${l.assumed.length && !l.counted ? `. Assumed: ${l.assumed.map((f) => fact(f).label.toLowerCase()).join(", ")}` : ""}`;
      const base = { boqKey: l.key, room: l.section, trade: row.trade, optional: false };
      const typed = input.typed[l.key];
      const chosen: Rate | undefined = typed ? undefined : input.picks[l.key] ? data.rates[l.key]?.find((r) => r.ids.join() === input.picks[l.key]) : data.rates[l.key]?.[0];
      if (input.picks[l.key] && !typed && !chosen) fail(`The rate for ${l.name.toLowerCase()} has changed. Reload the page.`);
      if (typed) {
        const values = { name: l.name, unit: UNIT[l.unit], trade: row.trade, costFils: typed.costFils, priceFils: typed.priceFils };
        const [p] = await tx.insert(products).values({ ...values, studioId: actor.studioId, code: `BOQ-${l.key.toUpperCase()}`, category: l.section, showcase: false })
          .onConflictDoUpdate({ target: [products.studioId, products.code], set: { ...values, active: true, updatedAt: new Date() } }).returning();
        await tx.insert(boqRates).values({ studioId: actor.studioId, key: l.key, productId: p.id }).onConflictDoUpdate({ target: [boqRates.studioId, boqRates.key], set: { productId: p.id } });
        made.push({ ...base, productId: p.id, name: p.name, spec: null, labour: false, unit: p.unit, quantity: l.quantity, costFils: p.costFils, priceFils: p.priceFils, why });
        priced.push({ line: l, fils: Math.round(p.priceFils * l.quantity), own: true, counted: l.counted });
      } else if (chosen) {
        for (const pid of chosen.ids) {
          const p = byId.get(pid)!;
          made.push({ ...base, productId: p.id, name: p.name, spec: p.spec, labour: p.labour, unit: p.unit, quantity: l.quantity * chosen.times, costFils: p.costFils, priceFils: p.priceFils, why: chosen.library ? `${why}. Guide price from the ready-made library` : why });
        }
        priced.push({ line: l, fils: Math.round(chosen.priceFils * l.quantity), own: !chosen.library, counted: l.counted });
        if (input.picks[l.key] && !chosen.library) await tx.insert(boqRates).values({ studioId: actor.studioId, key: l.key, productId: chosen.ids[0] }).onConflictDoUpdate({ target: [boqRates.studioId, boqRates.key], set: { productId: chosen.ids[0] } });
      } else none.push(l.name);
    }
    if (!made.length) fail("None of these rows has a rate yet. Type at least one.");
    const old = await linesOf(tx, id);
    const stay = old.filter((l) => !l.boqKey && !gives(quote, l));
    const gone = old.filter((l) => !stay.includes(l)).map((l) => l.id);
    if (gone.length) await tx.delete(quotationLines).where(inArray(quotationLines.id, gone));
    if (stay.length + made.length > 5_000) fail("A quotation can have up to 5,000 lines");
    const from = Math.max(-1, ...stay.map((l) => l.position)) + 1;
    await tx.insert(quotationLines).values(made.map(({ why: _, ...l }, n) => (void _, { ...l, position: from + n, quotationId: id })));

    const s = surety(priced);
    const guide = priced.filter((p) => !p.own).length;
    const ask = [
      ...(s.next.length ? [`Find out first: ${s.next.slice(0, 5).map((f) => fact(f.key).label.toLowerCase()).join(", ")}. Until then ${100 - s.known}% of this price rests on assumptions.`] : []),
      ...(guide ? [`${guide === 1 ? "1 row uses" : `${guide} rows use`} guide prices from the ready-made library. Put your own rates in the catalogue.`] : []),
      ...(none.length ? [`${none.length === 1 ? "1 row has no rate and was" : `${none.length} rows have no rate and were`} left out: ${none.slice(0, 6).join("; ")}${none.length > 6 ? `, and ${none.length - 6} more` : ""}. Type the rates in the list of works.`] : []),
      ...(stay.length ? [`${stay.length === 1 ? "1 other line" : `${stay.length} other lines`} stayed on the quotation. Check that nothing is in twice.`] : []),
    ];
    const at = new Date().toISOString();
    const draft: DraftNote = { at, by: actor.name, lines: [...(quote.draft?.lines ?? []).filter((l) => stay.some((o) => o.name === l.name && o.room === l.room)), ...made.map((l) => ({ name: l.name, room: l.room ?? null, why: l.why }))], rooms: quote.draft?.rooms ?? [], ask };
    const keys = new Set(all.map((l) => l.key));
    const boq: BoqNote = { ...job, given: input.given, counted: Object.fromEntries(Object.entries(input.counted).filter(([k]) => keys.has(k))), left: input.left.filter((k) => keys.has(k)), at, by: actor.name };
    await touch(tx, id, { draft, boq, estimatorId: quote.estimatorId ?? actor.userId, exclusions: quote.exclusions ?? USUAL_EXCLUSIONS[quote.lang] });
    await log(tx, actor.studioId, lead.id, actor.userId, `Filled ${quote.number} from the list of works for a ${KINDS[job.kind].toLowerCase()}`);
    if (quote.estimatorId && quote.estimatorId !== actor.userId) await notify(tx, actor.studioId, [quote.estimatorId], actor.userId, { title: `${quote.number} has a list of works`, detail: `${lead.title}. ${plural(made.length, "line")}`, href: `/quotes/${id}` });
    // Who measures is told what to find out, never what it is worth.
    if (input.ask && s.next.length) await make(tx, actor.studioId, { key: `boq:${lead.id}`, again: true, to: await pick(tx, actor.studioId, DOES.measure), title: `Find the missing numbers for ${lead.title}`, note: s.next.slice(0, 8).map((f) => `${fact(f.key).label}: ${fact(f.key).get.toLowerCase()}`).join("\n"), due: addDays(today(), 2), leadId: lead.id });
    return { lines: made.length, none: none.length };
  });
}
const UNIT = { "m²": "sqm", m: "m", "no.": "pcs", job: "job", month: "month", "sq ft": "sq ft" } as const;
