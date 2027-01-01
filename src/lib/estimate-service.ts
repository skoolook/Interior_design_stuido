/** The first draft of a price, made for the estimator. It never leaves the studio: a person checks it and finishes the quotation. */
import "server-only";
import { and, count, desc, eq, isNotNull, ne } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { clients, leads, products, quotationLines, quotations, studios } from "@/db/schema";
import { WORKS, atTodaysCost, fromSurvey, openPoints, readBrief, usualPerSqm, usuallyToo, weeksFor, worksFor, type DraftLine, type DraftNote, type Past, type Want } from "./estimate";
import { addDays, plural, today } from "./procurement";
import { priceBook } from "./procurement-data";
import { fail, need, type Actor, type Tx } from "./procurement-service";
import { USUAL_EXCLUSIONS } from "./proposal";
import { EDITABLE, quoteTotals } from "./quotes";
import { latestRates, roomLines, setKit } from "./room-service";
import { levelFor } from "./segments";
import { choice, setInfo, setRoom } from "./sets";
import { linesOf, lockQuote, log, notify } from "./studio-service";
import { areaOf, suggestRisk } from "./survey";
import { measured, surveyOf } from "./survey-service";

const SQFT = 0.092903;
const FRESH = 180;

/** Works the draft out. Reads only, so nothing is locked meanwhile. */
export async function workOut(studioId: string, quoteId: string) {
  const [row] = await db.select({ q: quotations, lead: leads, studio: studios }).from(quotations).innerJoin(leads, eq(leads.id, quotations.leadId)).innerJoin(clients, eq(clients.id, leads.clientId)).innerJoin(studios, eq(studios.id, quotations.studioId)).where(and(eq(quotations.id, quoteId), eq(quotations.studioId, studioId)));
  if (!row) fail("Quotation not found");
  const { q, lead, studio } = row;
  const survey = await surveyOf(lead.id);
  const known = (survey ? measured(survey) : []).map((r) => ({ name: r.name, kind: r.kind, sqm: areaOf(r)!, wall: (2 * (r.w! + r.d!) * r.h!) / 1e6 - (r.doors ?? 0) * 1.9 - (r.windows ?? 0) * 1.8 }));
  // A few measured rooms of a large place say nothing about the rest.
  const sized = lead.areaSqft ? lead.areaSqft * SQFT : null;
  const whole = known.reduce((n, r) => n + r.sqm, 0);
  const all = known.length > 0 && (!!survey?.doneAt || !sized || whole >= sized * 0.7);
  const sqm = Math.round((all ? whole : (sized ?? whole)) * 10) / 10;
  const level = levelFor(lead);

  // Furniture and rooms, with the studio's own pieces.
  const said = lead.scope === "design_only" ? [] : readBrief(q.brief ?? lead.notes, lead.projectType);
  const wants: Want[] = lead.scope === "design_only" ? [] : [...said, ...fromSurvey(known, said)];
  const lines: DraftLine[] = [];
  const missing: string[] = [];
  if (wants.length) {
    const [kit, rates] = await Promise.all([setKit(studioId), latestRates(studioId)]);
    for (const w of wants)
      for (let i = 1; i <= w.many; i++) {
        const name = w.many > 1 ? `${w.name} ${i}` : w.name;
        const asks = setInfo(w.key).asks;
        // A set has a largest size. What is over it is made with more of the same.
        const [main, value] = Object.entries(w.n)[0] ?? [];
        const times = main && value! > asks[main].max ? Math.ceil(value! / asks[main].max) : 1;
        const n = main ? { ...w.n, [main]: Math.max(asks[main].min, Math.ceil(value! / times)) } : w.n;
        const { data } = setRoom(choice(w.key, { type: w.type, level, n }), kit.pieces);
        const made = data.items.length ? await roomLines(db as unknown as Tx, { studioId, data: { ...data, floor: null }, rates, name }) : [];
        if (!made.length) { if (i === 1) missing.push(w.name.toLowerCase()); continue; }
        lines.push(...made.map((l) => ({ ...l, quantity: l.quantity * times, why: `${w.why}: ${setInfo(w.key).label.toLowerCase()}${value ? `, ${value} ${asks[main!].label.toLowerCase()}` : ""}` })));
      }
  }

  // What sales asked for by name.
  const wishes = [...(q.brief ?? "").matchAll(/^Add ([\d,.]+) (.+)$/gm)].map((m) => ({ quantity: Number(m[1].replace(/,/g, "")), rest: m[2] }));
  /** "pcs Sofa in oak in Living room": the unit goes, and any " in " may start the room. */
  const names = wishes.flatMap(({ rest }) => { const words = rest.split(" "); return [1, 2, 3].flatMap((unit) => { const parts = words.slice(unit).join(" ").split(" in "); return parts.map((_, n) => parts.slice(0, n + 1).join(" in ")); }); });
  const goods = names.length ? await db.select().from(products).where(and(eq(products.studioId, studioId), products.active, inArray(products.name, names))) : [];
  for (const w of wishes) {
    const p = goods.filter((g) => w.rest.startsWith(`${g.unit} ${g.name}`)).sort((a, b) => b.name.length - a.name.length)[0];
    if (!p || !w.quantity) { missing.push(w.rest); continue; }
    const room = w.rest.slice(p.unit.length + p.name.length + 1).replace(/^ in /, "").trim() || null;
    lines.push({ productId: p.id, room, name: p.name, spec: p.spec, trade: p.trade, labour: p.labour, optional: false, unit: p.unit, quantity: w.quantity, costFils: p.costFils, priceFils: p.priceFils, why: "Sales asked for it" });
  }

  // The works, by size.
  const weeks = q.weeks ?? lead.timelineWeeks ?? weeksFor(sqm);
  const pieces = lines.filter((l) => !l.labour && l.unit === "pcs").reduce((n, l) => n + l.quantity, 0);
  const works = sqm || lead.scope === "furniture" || lead.scope === "joinery" ? worksFor({
    type: lead.projectType, scope: lead.scope, sqm, measured: all, wallSqm: all ? Math.round(known.reduce((n, r) => n + Math.max(0, r.wall), 0)) : null, budget: level === "budget", weeks,
    desks: said.filter((w) => w.key === "desks").reduce((n, w) => n + (w.n.people ?? 0), 0), pieces, strip: survey?.answers.state === "strip",
  }) : [];
  const found = works.length ? await db.select().from(products).where(and(eq(products.studioId, studioId), products.active, inArray(products.code, works.flatMap((w) => w.codes)))) : [];
  for (const w of works) {
    const p = w.codes.map((c) => found.find((f) => f.code === c)).find((x) => x && x.priceFils > 0);
    if (!p) { missing.push(w.what); continue; }
    lines.push({ productId: p.id, room: WORKS, name: p.name, spec: p.spec, trade: p.trade, labour: p.labour, optional: false, unit: p.unit, quantity: w.quantity, costFils: p.costFils, priceFils: p.priceFils, why: w.why });
  }

  // The studio's own similar jobs: what they had too, and what they cost.
  const before = sqm ? await db.select({ q: quotations, sqft: leads.areaSqft }).from(quotations).innerJoin(leads, eq(leads.id, quotations.leadId))
    .where(and(eq(quotations.studioId, studioId), ne(quotations.leadId, lead.id), inArray(quotations.status, ["ready", "sent", "accepted"]), eq(leads.projectType, lead.projectType), eq(leads.scope, lead.scope), isNotNull(leads.areaSqft)))
    .orderBy(desc(quotations.createdAt)).limit(40) : [];
  const near = before.filter((b) => b.sqft! * SQFT > sqm / 3 && b.sqft! * SQFT < sqm * 3).slice(0, 8);
  const old = near.length ? Map.groupBy(await db.select().from(quotationLines).where(inArray(quotationLines.quotationId, near.map((n) => n.q.id))), (l) => l.quotationId) : new Map<string, (typeof quotationLines.$inferSelect)[]>();
  const past: Past[] = near.map((n) => ({ sqm: n.sqft! * SQFT, netFils: quoteTotals(n.q, old.get(n.q.id) ?? []).netFils, lines: (old.get(n.q.id) ?? []).map(({ productId, room, name, spec, trade, labour, optional, unit, quantity, costFils, priceFils }) => ({ productId, room, name, spec, trade, labour, optional, unit, quantity, costFils, priceFils })) }));
  if (lead.scope !== "design_only") lines.push(...usuallyToo(past, lines, sqm));

  // Today's cost, from the last real order.
  const since = addDays(today(), -FRESH);
  const book = new Map((await priceBook(studioId)).flatMap((b) => { const last = b.buys[0]; return last.at && last.at.toISOString().slice(0, 10) >= since ? [[`${b.name.trim().toLowerCase()}|${b.unit.toLowerCase()}`, last] as const] : []; }));
  const priced = lines.map((l) => atTodaysCost(l, book.get(`${l.name.trim().toLowerCase()}|${l.unit.toLowerCase()}`)));

  const riskPct = q.riskPct || suggestRisk(survey && { answers: survey.answers, done: !!survey.doneAt }).pct;
  const totals = quoteTotals({ ...q, riskPct }, priced);
  const ask = openPoints({ brief: q.brief ?? lead.notes, type: lead.projectType, scope: lead.scope, measured: all, sqm: Math.round(sqm), netFils: totals.netFils, budgetAed: lead.budgetMaxAed, perSqm: usualPerSqm(past), wants, missing: [...new Set(missing)], marginPct: totals.marginPct, minPct: studio.minMarginPct });
  return { quote: q, lead, lines: priced, riskPct, weeks, ask, totals };
}

/** Enough to start from: a size, a brief, or notes that say something. */
export const canDraft = (q: { status: string; draft: unknown }, lead: { areaSqft: number | null }, brief: string | null) => q.status === "requested" && !q.draft && (!!lead.areaSqft || !!brief);

export async function draftQuote(actor: Actor, id: string) {
  need(actor, "price_quotes");
  const [{ n }] = await db.select({ n: count() }).from(quotationLines).where(eq(quotationLines.quotationId, id));
  if (n) fail("This quotation already has lines");
  const d = await workOut(actor.studioId, id);
  if (!d.lines.length) fail("There is too little to go on. Add the size or a brief first.");
  return db.transaction(async (tx) => {
    const { quote, lead } = await lockQuote(tx, actor, id);
    if (!EDITABLE.includes(quote.status)) fail("This quotation has already been priced");
    if ((await linesOf(tx, id)).length || quote.updatedAt.getTime() !== d.quote.updatedAt.getTime() || quote.brief !== d.quote.brief) fail("Someone just changed this quotation. Reload the page.");
    await tx.insert(quotationLines).values(d.lines.map(({ why: _, ...l }, position) => (void _, { ...l, position, quotationId: id })));
    const draft: DraftNote = { at: new Date().toISOString(), by: actor.auto ? "Fitwise" : actor.name, lines: d.lines.map((l) => ({ name: l.name, room: l.room, why: l.why })), rooms: [...new Set(d.lines.flatMap((l) => (l.room && l.room !== WORKS ? [l.room] : [])))], ask: d.ask };
    // The date of the last change stays, so someone with the page open can still save their own version.
    await tx.update(quotations).set({ draft, riskPct: d.riskPct, weeks: d.weeks, exclusions: quote.exclusions ?? USUAL_EXCLUSIONS[quote.lang] }).where(eq(quotations.id, id));
    await log(tx, actor.studioId, lead.id, actor.auto ? null : actor.userId, `${actor.auto ? "Fitwise made" : "Made"} a first draft of ${quote.number} for the estimator`);
    if (quote.estimatorId !== actor.userId || actor.auto) await notify(tx, actor.studioId, [quote.estimatorId], actor.auto ? null : actor.userId, { title: `Check the draft of ${quote.number}`, detail: `${lead.title}. ${plural(d.lines.length, "line")}, ${plural(d.ask.length, "point")} to decide`, href: `/quotes/${id}` });
    return d.lines.length;
  });
}
