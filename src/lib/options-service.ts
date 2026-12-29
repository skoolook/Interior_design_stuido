/** Two or three designs from the survey, made with what the studio can get, for the client to choose from. */
import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clients, designSets, leads, rooms, studios } from "@/db/schema";
import { onOpened } from "./automation-service";
import { surfaceAreas, usedMaterials, usedProducts, type RoomData } from "./cabinet";
import { NAMES, draft, guessRooms, plans, shareFor, within, type DesignOption, type Measured, type OptionRoom } from "./design-options";
import { availability, replaceItem, type Alts } from "./levels";
import type { Mats } from "./materials";
import { isId, moneyShort } from "./procurement";
import { byWhom, fail, newToken, type Actor, type Tx } from "./procurement-service";
import { canDesign, latestRates, roomLines, sellingMaterials, setKit, standIns } from "./room-service";
import { levelFor, segmentInfo, segmentOf } from "./segments";
import { freeName } from "./space";
import { leadFor, log, notify, quoteFromRoom, quotedRooms, type QuoteLineInput } from "./studio-service";
import { saidOf } from "./supplier-link";
import { sure, type SurveyKind } from "./survey";
import { measured, seesLead, surveyOf } from "./survey-service";

type Lead = typeof leads.$inferSelect;
const MIN_PIECES = 60;

/** What a supplier said they can't deliver is changed for the closest thing that can be had. */
function avoid(list: OptionRoom[], alts: Alts, gone: Set<string>): OptionRoom[] {
  const change = (d: RoomData): RoomData => ({
    ...d,
    items: d.items.map((i) => {
      if (!i.productId || !gone.has(i.productId)) return i;
      const now = alts[i.productId]?.find((a) => a.id === i.productId);
      const best = (alts[i.productId] ?? []).filter((a) => !gone.has(a.id)).sort((a, b) => Math.abs(a.priceFils - (now?.priceFils ?? 0)) - Math.abs(b.priceFils - (now?.priceFils ?? 0)))[0];
      return best ? replaceItem(d, i, best) : i;
    }),
  });
  return list.map((r) => ({ ...r, data: change(r.data) }));
}

const targetOf = (lead: Pick<Lead, "budgetMaxAed" | "scope">) => (lead.budgetMaxAed ? Math.round(lead.budgetMaxAed * shareFor(lead.scope)) * 100 : null);

/** Works the options out. Reads only, so the lead isn't locked for the seconds this takes. */
export async function draftOptions(studioId: string, lead: Lead, list: Measured[], target: number | null): Promise<DesignOption[]> {
  const kit = await setKit(studioId);
  if (kit.pieces.length < MIN_PIECES) fail("The designs use your catalogue, and it is almost empty. Add the ready-made library in the experience centre first.");
  const mats: Mats = Object.fromEntries(kit.mats.map((m) => [m.id, m]));
  const shelf = { mats: kit.mats, rates: kit.rates, pieces: kit.pieces, goods: kit.prices };
  const all = await Promise.all(
    plans(levelFor(lead), segmentInfo(segmentOf(lead)).looks).map(async (p): Promise<Omit<DesignOption, "name">> => {
      const first = draft(p, list, shelf);
      const alts = await standIns(studioId, first.flatMap((r) => usedProducts(r.data)), false);
      const said = await saidOf(studioId, [...Object.values(alts).flat().map((a) => a.id), ...kit.mats.map((m) => m.id)].slice(0, 400));
      const gone = new Set(Object.entries(said).filter(([, s]) => s.status === "unavailable").map(([id]) => id));
      const can: Alts = Object.fromEntries(Object.entries(alts).map(([id, a]) => [id, a.filter((x) => !gone.has(x.id) || x.id === id)]));
      const fit = within(avoid(first, can, gone), target, shelf, can);
      const stock = Object.fromEntries(Object.values(can).flat().map((a) => [a.id, a.left]));
      const needs = fit.rooms.flatMap((r) => availability(r.data, mats, stock, surfaceAreas(r.data), [], said));
      const things = new Map(needs.map((n) => [n.key, n]));
      const ready = [...things.values()].filter((n) => n.state === "stock" || n.state === "supplier").length;
      const days = [...things.values()].reduce((m, n) => Math.max(m, n.state === "stock" ? 0 : (n.days ?? 0)), 0);
      return { ...p, rooms: fit.rooms, priceFils: fit.priceFils, within: fit.ok, have: ready, order: things.size - ready, days: days || null };
    }),
  );
  if (!all.some((o) => o.rooms.some((r) => r.data.items.length))) fail("Nothing in your catalogue fits these rooms");
  const cheap = all.sort((a, b) => a.priceFils - b.priceFils);
  const fits = cheap.filter((o) => o.within);
  // At least two to compare. If the budget is too small for that, the cheapest two are shown for what they are.
  return (fits.length >= 2 ? fits : cheap.slice(0, 2)).map((o, n) => ({ ...o, name: NAMES[n] }));
}

export async function makeOptions(actor: Actor, leadId: string, input: { targetFils?: number | null; note?: string | null } = {}) {
  if (!canDesign(actor)) fail("Your role can't do that");
  const [lead] = isId(leadId) ? await db.select().from(leads).where(eq(leads.id, leadId)) : [];
  if (!lead || lead.studioId !== actor.studioId || !seesLead(actor, lead)) fail("Lead not found");
  if (lead.stage === "lost") fail("This lead is marked as lost. Reopen it first.");
  const survey = await surveyOf(leadId);
  const known = survey ? measured(survey).map((r): Measured => ({ name: r.name, kind: r.kind as SurveyKind, w: sure(r.w, r.w2)!, d: sure(r.d, r.d2)!, h: sure(r.h, r.h2)! })) : [];
  if (!known.length && !lead.areaSqft) fail("Measure the rooms first, or add the size to the lead");
  const target = input.targetFils ?? targetOf(lead);
  const options = await draftOptions(actor.studioId, lead, known.length ? known : guessRooms(lead.projectType, lead.areaSqft! * 0.092903), target);
  await db.transaction(async (tx) => {
    await leadFor(tx, actor, leadId);
    const set = { options, targetFils: target, note: input.note ?? null, sharedAt: null, viewedAt: null, chosen: null, chosenAt: null, chosenBy: null, comment: null, createdById: actor.userId, madeAt: new Date() };
    await tx.insert(designSets).values({ ...set, studioId: actor.studioId, leadId, token: newToken() }).onConflictDoUpdate({ target: designSets.leadId, set });
    await log(tx, actor.studioId, leadId, byWhom(actor), `${actor.auto ? "Fitwise made" : "Made"} ${options.length} design options, ${moneyShort(options[0].priceFils)} to ${moneyShort(options.at(-1)!.priceFils)}`);
  });
  return options.length;
}

async function lockSet(tx: Tx, actor: Actor, leadId: string) {
  if (!canDesign(actor)) fail("Your role can't do that");
  const lead = isId(leadId) ? await leadFor(tx, actor, leadId) : fail("Lead not found");
  if (!seesLead(actor, lead)) fail("Lead not found");
  const [set] = await tx.select().from(designSets).where(eq(designSets.leadId, leadId));
  if (!set) fail("Make the options first");
  return { lead, set };
}
export async function shareOptions(actor: Actor, leadId: string, on: boolean) {
  await db.transaction(async (tx) => {
    const { set } = await lockSet(tx, actor, leadId);
    if (!on && set.chosen) fail("The client has already chosen");
    // A new address after closing, so an old link stays closed.
    await tx.update(designSets).set(on ? { sharedAt: set.sharedAt ?? new Date() } : { sharedAt: null, token: newToken() }).where(eq(designSets.id, set.id));
    if (on && !set.sharedAt) await log(tx, actor.studioId, leadId, actor.userId, "Shared the design options with the client");
  });
}

type SetRow = typeof designSets.$inferSelect;
/** The chosen design becomes 3D rooms to work on, and lines in the quotation. */
async function take(tx: Tx, lead: Lead, set: SetRow, option: DesignOption, by: { userId: string | null; name: string }, comment: string | null) {
  const rates = await latestRates(lead.studioId, tx);
  const taken = await quotedRooms(tx, lead.id);
  const lines: QuoteLineInput[] = [];
  const made: { id: string }[] = [];
  for (const r of option.rooms) {
    if (!r.data.items.length && !r.data.floor) continue;
    const name = freeName(r.name, taken);
    taken.push(name);
    lines.push(...(await roomLines(tx, { studioId: lead.studioId, data: r.data, rates, name })));
    made.push((await tx.insert(rooms).values({ studioId: lead.studioId, leadId: lead.id, name: `${r.name}, ${option.name.toLowerCase()}`.slice(0, 120), data: r.data, rates, token: newToken(), createdById: set.createdById }).returning({ id: rooms.id }))[0]);
  }
  const q = lead.stage === "lost" || lead.stage === "won" || !lines.length ? null : await quoteFromRoom(tx, lead, by.userId, freeName(option.name, taken), lines, "design option");
  if (q?.added) for (const m of made) await tx.update(rooms).set({ quotationId: q.id }).where(eq(rooms.id, m.id));
  await tx.update(designSets).set({ chosen: option.key, chosenAt: new Date(), chosenBy: by.name, comment }).where(eq(designSets.id, set.id));
  await log(tx, lead.studioId, lead.id, by.userId, `${by.name} chose the design "${option.name}"${comment ? `: ${comment}` : ""}`);
  await notify(tx, lead.studioId, [lead.ownerId, set.createdById], by.userId, { title: `Design chosen: ${option.name}`, detail: `${lead.title}${q?.added ? ". The quotation is being priced" : ""}`, href: q?.added ? `/quotes/${q.id}` : `/leads/${lead.id}/design` });
  return q?.added ? q.id : null;
}
export async function takeOption(actor: Actor, leadId: string, key: string) {
  return db.transaction(async (tx) => {
    const { lead, set } = await lockSet(tx, actor, leadId);
    if (set.chosen) fail("One of the options is already chosen");
    const option = set.options.find((o) => o.key === key) ?? fail("Choose one of the options");
    return take(tx, lead, set, option, actor, null);
  });
}

// The client's side ----------------------------------------------------------------------------------

export async function optionsByToken(token: string) {
  if (!/^[\w-]{20,100}$/.test(token)) return null;
  const [row] = await db.select({ set: designSets, lead: leads, client: clients, studio: studios }).from(designSets).innerJoin(leads, eq(leads.id, designSets.leadId)).innerJoin(clients, eq(clients.id, leads.clientId)).innerJoin(studios, eq(studios.id, designSets.studioId)).where(eq(designSets.token, token));
  return row?.set.sharedAt ? row : null;
}
/** The finishes that these options show, without what they cost. */
export async function finishesOf(studioId: string, options: DesignOption[]) {
  const used = new Set(options.flatMap((o) => o.rooms.flatMap((r) => [...usedMaterials(r.data)])));
  return (await sellingMaterials(studioId)).filter((m) => used.has(m.id));
}
async function lockByToken(tx: Tx, token: string) {
  const [ref] = await tx.select({ leadId: designSets.leadId }).from(designSets).where(eq(designSets.token, token));
  if (!ref) fail("This link is no longer in use. Please contact the studio.");
  const [lead] = await tx.select().from(leads).where(eq(leads.id, ref.leadId)).for("no key update");
  const [set] = await tx.select().from(designSets).where(eq(designSets.token, token));
  if (!set?.sharedAt) fail("This link is no longer in use. Please contact the studio.");
  return { lead, set };
}
export async function optionsOpened(token: string) {
  await db.transaction(async (tx) => {
    const [ref] = await tx.select({ id: designSets.id }).from(designSets).where(eq(designSets.token, token));
    if (!ref) return;
    const { lead, set } = await lockByToken(tx, token);
    if (set.viewedAt || set.chosen) return;
    await tx.update(designSets).set({ viewedAt: new Date() }).where(eq(designSets.id, set.id));
    await onOpened(tx, lead, "the design options", set.id);
  });
}
/** `key` null means none of them yet. `madeAt` is the version on the client's screen. */
export async function chooseOption(token: string, a: { key: string | null; name: string; comment: string | null; madeAt: number }) {
  await db.transaction(async (tx) => {
    const { lead, set } = await lockByToken(tx, token);
    if (set.chosen) fail("One of the designs is already chosen. Thank you.");
    if (set.madeAt.getTime() !== a.madeAt) fail("The studio changed the designs. Please reload the page.");
    if (a.key == null) {
      if (!a.comment) fail("Tell us what you would change");
      await tx.update(designSets).set({ comment: a.comment }).where(eq(designSets.id, set.id));
      await log(tx, lead.studioId, lead.id, null, `${a.name} about the designs: ${a.comment}`);
      await notify(tx, lead.studioId, [lead.ownerId, set.createdById], null, { title: `${a.name} wants the designs changed`, detail: a.comment.slice(0, 200), href: `/leads/${lead.id}/design` });
      return;
    }
    const option = set.options.find((o) => o.key === a.key) ?? fail("Choose one of the designs");
    await take(tx, lead, set, option, { userId: null, name: a.name }, a.comment);
  });
}
