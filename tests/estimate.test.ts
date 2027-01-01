/** The first draft of a price: what the brief says, what the size needs, what the studio did before, and who may see it. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq, inArray, like } from "drizzle-orm";
import { db } from "@/db";
import { activities, autoRuns, clients, leads, memberships, notifications, products, quotationLines, quotations, studioSettings, studios, users, type Role } from "@/db/schema";
import type { StudioContext } from "@/lib/auth";
import { autopilot } from "@/lib/autopilot";
import { setAuto } from "@/lib/department-service";
import { WORKS, atTodaysCost, fromSurvey, openPoints, readBrief, usualPerSqm, usuallyToo, weeksFor, worksFor, type DraftLine, type Past, type Site } from "@/lib/estimate";
import { draftQuote } from "@/lib/estimate-service";
import { libraryProducts } from "@/lib/library-full";
import { SET_CODES } from "@/lib/sets";
import type { Actor } from "@/lib/procurement-service";
import { getQuote, listQuotes } from "@/lib/studio-data";
import * as flow from "@/lib/studio-service";

const brief = (t: string, type: Parameters<typeof readBrief>[1] = "office") => readBrief(t, type).map((w) => `${w.many > 1 ? `${w.many}x` : ""}${w.key}${Object.keys(w.n).length ? `:${Object.values(w.n).join("/")}` : ""}`).sort();

it("reads rooms and numbers out of a brief", () => {
  assert.deepEqual(brief("12 workstations, meeting room for 8, warm wood finishes."), ["desks:12", "meeting:8"]);
  assert.deepEqual(brief("Reception, 3 meeting rooms, two phone booths and a pantry. 40 staff"), ["3xmeeting", "desks:40", "pantry", "quiet:2", "reception"]);
  assert.deepEqual(brief("2 meeting rooms for 6, one training room, an 8-seat board room"), ["2xmeeting:6", "training"]);
  assert.deepEqual(brief("two manager's cabins"), ["2xmanager"]);
  assert.deepEqual(brief("40 covers, banquette along the window, terrazzo counter.", "f_and_b"), ["booths:3", "counter", "dining:9"]);
  assert.deepEqual(brief("Two bedrooms, majlis for 14, living room and kitchen", "villa"), ["2xbed", "kitchen", "majlis:14", "sofas"]);
  assert.deepEqual(brief("3 BHK", "apartment"), ["3xbed"]);
  assert.deepEqual(brief("Children's room, dining for 8", "villa"), ["family:8", "kids"]);
  assert.deepEqual(brief("Display walls and cash desk.", "retail"), ["cash", "display"]);
});
it("leaves out what the client doesn't want, and what isn't furniture", () => {
  assert.deepEqual(brief("10 desks, no reception, without a pantry"), ["desks:10"]);
  assert.deepEqual(brief("Keep the kitchen. New living room", "villa"), ["sofas"]);
  assert.deepEqual(brief("Client asked for a better price."), []);
  assert.deepEqual(brief("Add 3 pcs Meeting table"), [], "a wish is a line of its own");
  assert.deepEqual(brief("meeting room of 20 sqm"), ["meeting"], "a size is not a number of people");
  assert.deepEqual(brief(""), []);
  assert.ok(readBrief("99 meeting rooms", "office")[0].many <= 30);
});
it("adds measured rooms the brief forgot", () => {
  const have = readBrief("meeting room for 6", "office");
  assert.deepEqual(fromSurvey([{ name: "Hall", kind: "openoffice", sqm: 64 }, { name: "Board", kind: "meeting", sqm: 20 }, { name: "Store", kind: "store", sqm: 9 }], have).map((w) => [w.key, w.name, w.n]), [["desks", "Hall", { people: 8 }]]);
});
const site: Site = { type: "office", scope: "full_fit_out", sqm: 100, wallSqm: null, measured: false, budget: false, weeks: 6, desks: 12, pieces: 30, strip: false };
const q = (s: Partial<Site>) => Object.fromEntries(worksFor({ ...site, ...s }).map((w) => [w.what, w.quantity]));
it("works out the building work from the size", () => {
  const w = q({});
  assert.deepEqual([w["the floor"], w["laying the floor"], w.paint, w["power points"], w["data points"], w["site supervision"], w["the permit"]], [108, 100, 240, 25, 12, 18, 1]);
  assert.equal(q({ wallSqm: 180 }).paint, 180);
  assert.equal(q({ type: "villa" })["the permit"], undefined);
  assert.equal(q({ type: "f_and_b" })["the food approval"], 1);
  assert.ok(q({ scope: "renovation" })["taking out the old work"] && !q({ scope: "renovation" })["the ceiling"]);
  assert.ok(q({ strip: true })["taking out the old work"]);
  assert.deepEqual(Object.keys(q({ scope: "furniture" })), ["delivery", "assembly"]);
  assert.deepEqual(q({ scope: "furniture", pieces: 0 }), {});
  assert.deepEqual(q({ scope: "design_only" }), { "the design work": 100 });
  assert.equal(weeksFor(120), 6);
});
const line = (name: string, x: Partial<DraftLine> = {}): DraftLine => ({ productId: null, room: null, name, spec: null, trade: "mep", labour: true, optional: false, unit: "point", quantity: 10, costFils: 100_00, priceFils: 150_00, why: "Because", ...x });
it("learns from similar jobs, but only what comes back", () => {
  const past: Past[] = [
    { sqm: 100, netFils: 100_000_00, lines: [line("Sprinkler"), line("Sofa", { trade: "furniture", labour: false }), line("Vinyl", { trade: "flooring", labour: false }), line("Extra", { optional: true })] },
    { sqm: 200, netFils: 240_000_00, lines: [line("sprinkler ", { quantity: 40 }), line("Sofa", { trade: "furniture", labour: false }), line("Vinyl", { trade: "flooring", labour: false }), line("Extra", { optional: true }), line("Once")] },
  ];
  const out = usuallyToo(past, [line("Carpet", { trade: "flooring", labour: false })], 50);
  assert.deepEqual(out.map((l) => [l.name, l.quantity, l.room]), [["Sprinkler", 8, WORKS]], "15 for every 100 m², and no second floor");
  assert.deepEqual(usuallyToo(past, [line("Sprinkler")], 50).map((l) => l.name), ["Vinyl"]);
  assert.equal(usuallyToo(past.slice(0, 1), [], 50).length, 0, "once is not a habit");
  assert.equal(usualPerSqm(past), 1100_00);
  assert.equal(usualPerSqm(past.slice(1)), null);
});
it("uses the last price paid, and never sells cheaper by itself", () => {
  assert.deepEqual([atTodaysCost(line("A"), { rateFils: 120_00, supplier: "S" })].map((l) => [l.costFils, l.priceFils]), [[120_00, 180_00]]);
  assert.deepEqual([atTodaysCost(line("A"), { rateFils: 80_00, supplier: "S" })].map((l) => [l.costFils, l.priceFils]), [[80_00, 150_00]]);
  assert.equal(atTodaysCost(line("A", { costFils: 0 }), { rateFils: 80_00, supplier: "S" }).priceFils, 150_00);
  assert.equal(atTodaysCost(line("A"), undefined).why, "Because");
});
it("says what a person still has to decide", () => {
  const base = { brief: "Ground floor only. Loves bouclé and walnut.", type: "villa" as const, scope: "full_fit_out" as const, measured: false, sqm: 100, netFils: 200_000_00, budgetAed: 150_000, perSqm: 1000_00, wants: [], missing: ["the ceiling"], marginPct: 12, minPct: 20 };
  const all = openPoints(base).join("\n");
  for (const re of [/Nobody has measured/, /walnut and bouclé/, /“Ground floor only”/, /no rooms or furniture/, /no price for the ceiling/, /AED 50,000 above/, /100% above your similar/, /below your minimum of 20%/]) assert.match(all, re);
  assert.match(openPoints({ ...base, budgetAed: 800_000 }).join(), /is 25% of the client's budget/);
  assert.deepEqual(openPoints({ ...base, brief: "x", scope: "furniture", budgetAed: null, perSqm: null, wants: readBrief("5 desks", "office"), missing: [], marginPct: 30 }), []);
});

// With a studio -------------------------------------------------------------------------------------------
const tag = `est-${process.pid}-${Date.now().toString(36)}`;
const A = {} as Record<string, Actor>;
let studioId = "", other: Actor;
const no = (p: Promise<unknown>, re: RegExp) => assert.rejects(p, re);
const job = async (title: string, x: Partial<typeof leads.$inferInsert> = {}) => {
  const [c] = await db.insert(clients).values({ studioId, name: title }).returning();
  return (await db.insert(leads).values({ studioId, clientId: c.id, title, projectType: "office", stage: "design", ownerId: A.sara.userId, areaSqft: 2000, ...x } as typeof leads.$inferInsert).returning())[0].id;
};
const ask = async (title: string, brief: string | null, x: Partial<typeof leads.$inferInsert> = {}) => flow.requestQuote(A.sara, await job(title, x), { brief, neededOn: null });
const get = async (id: string) => (await db.select().from(quotations).where(eq(quotations.id, id)))[0];
const linesFor = (id: string) => db.select().from(quotationLines).where(eq(quotationLines.quotationId, id)).orderBy(quotationLines.position);
const ctx = async (u: Actor): Promise<StudioContext> => ({ user: (await db.select().from(users).where(eq(users.id, u.userId)))[0], studio: (await db.select().from(studios).where(eq(studios.id, u.studioId)))[0], role: u.role, studios: [] });
const save = { discountPct: 0, validUntil: null, paymentTerms: null, notes: null };

before(async () => {
  const make = async (n: string, people: [string, Role][]) => {
    const [s] = await db.insert(studios).values({ name: `${tag} ${n}` }).returning();
    await db.insert(studioSettings).values({ studioId: s.id }).onConflictDoNothing();
    return Object.fromEntries(await Promise.all(people.map(async ([name, role]) => {
      const [u] = await db.insert(users).values({ email: `${tag}-${n}-${name}@example.test`, name, passwordHash: "x" }).returning();
      await db.insert(memberships).values({ userId: u.id, studioId: s.id, role });
      return [name, { studioId: s.id, userId: u.id, name, role } as Actor];
    })));
  };
  Object.assign(A, await make("a", [["olga", "owner"], ["sara", "salesperson"], ["eva", "estimator"], ["dan", "designer"]]));
  studioId = A.olga.studioId;
  other = (await make("b", [["x", "owner"]])).x;
  const codes = new Set(SET_CODES);
  const goods = [...libraryProducts(30)].filter((p) => codes.has(p.code) || p.labour || /^(FLR|PNT|CLG|TIL-6060|LGT-DWN)/.test(p.code)).slice(0, 1500);
  for (let i = 0; i < goods.length; i += 500) await db.insert(products).values(goods.slice(i, i + 500).map((p) => ({ ...p, studioId }))).onConflictDoNothing();
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, [studioId, other.studioId]));
  await db.delete(users).where(like(users.email, `${tag}%`));
  await db.$client.end();
});

let first = "";
it("drafts a price from the brief, and only people who price see it", async () => {
  first = await ask("Harbour", "12 workstations, meeting room for 8. Terrazzo in the lobby.");
  await no(draftQuote(A.sara, first), /role/);
  await no(draftQuote(A.dan, first), /role/);
  await no(draftQuote(other, first), /not found/);
  const was = await get(first);
  const n = await draftQuote(A.eva, first);
  const [now, lines] = [await get(first), await linesFor(first)];
  assert.equal(lines.length, n);
  assert.deepEqual([now.status, now.updatedAt.getTime(), now.riskPct, now.draft!.lines.length], ["requested", was.updatedAt.getTime(), 8, n]);
  assert.ok(lines.every((l) => l.priceFils > 0 && l.quantity > 0 && l.costFils <= l.priceFils), "nothing without a price");
  const rooms = new Set(lines.map((l) => l.room));
  for (const r of ["Open office", "Meeting room", WORKS]) assert.ok(rooms.has(r), `${r} in ${[...rooms]}`);
  assert.equal(lines.filter((l) => l.room === "Open office" && /chair/i.test(l.name)).reduce((s, l) => s + l.quantity, 0), 12);
  assert.equal(lines.find((l) => l.name === "Data point")!.quantity, 12);
  assert.match(now.draft!.ask.join(" "), /terrazzo/);
  const seen = async (u: Actor) => { const c = await ctx(u); const g = (await getQuote(c, first))!; const l = (await listQuotes(c)).find((x) => x.id === first)!; return [g.lines.length, g.totals.netFils > 0, !!g.quote.draft, l.totals.netFils > 0, !!l.draft]; };
  assert.deepEqual(await seen(A.sara), [0, false, false, false, false]);
  assert.deepEqual(await seen(A.eva), [n, true, true, true, true]);
  await no(draftQuote(A.eva, first), /already has lines/);
});
it("lets an open page win, and shows the numbers once a person has saved them", async () => {
  const q0 = await get(first);
  const l = (await linesFor(first)).slice(0, 3).map(({ productId, room, name, spec, trade, labour, optional, unit, quantity, costFils, priceFils }) => ({ productId, room, name, spec, trade, labour, optional, unit, quantity, costFils, priceFils }));
  await flow.saveQuote(A.eva, first, q0.updatedAt.toISOString(), { ...save, lines: l });
  assert.equal((await linesFor(first)).length, 3);
  assert.equal((await getQuote(await ctx(A.sara), first))!.lines.length, 3);
  assert.equal((await get(first)).status, "pricing");
});
it("puts in what sales asked for by name", async () => {
  const id = await ask("Wish", null, { scope: "furniture" });
  const [p] = await db.select().from(products).where(and(eq(products.studioId, studioId), eq(products.showcase, true), eq(products.active, true))).limit(1);
  await flow.askForProduct(A.sara, id, { productId: p.id, quantity: 7, room: "Room in the back" });
  await draftQuote(A.eva, id);
  assert.ok((await linesFor(id)).some((l) => l.productId === p.id && l.quantity === 7 && l.room === "Room in the back"));
});
it("makes more than the biggest set holds, and a real design replaces the guess", async () => {
  const lead = await job("Big", { areaSqft: 9000 });
  const id = await flow.requestQuote(A.sara, lead, { brief: "100 desks", neededOn: null });
  await draftQuote(A.eva, id);
  assert.equal((await linesFor(id)).filter((l) => l.room === "Open office" && /chair/i.test(l.name)).reduce((s, l) => s + l.quantity, 0), 100);
  const row = (await db.select().from(leads).where(eq(leads.id, lead)))[0];
  const add = (name: string) => db.transaction((tx) => flow.quoteFromRoom(tx, row, A.sara.userId, name, [{ productId: null, room: name, name: `Bench ${name}`, spec: null, trade: "furniture", labour: false, optional: false, unit: "pcs", quantity: 1, costFils: 1, priceFils: 2 }]));
  await add("Hall A");
  await add("Hall B");
  assert.deepEqual([...new Set((await linesFor(id)).map((l) => l.room))].sort(), ["Hall A", "Hall B", WORKS]);
  assert.match((await get(id)).draft!.ask[0], /aren't in twice/);
});
it("does it by itself where that is switched on, once, and tells the estimator", async () => {
  const id = await ask("Auto", "Reception and 4 desks");
  const bare = await ask("Bare", null, { areaSqft: null });
  await autopilot(studioId);
  assert.equal((await linesFor(id)).length, 0, "not switched on");
  await setAuto(A.olga, "estimation", true);
  await autopilot(studioId);
  await autopilot(studioId);
  const n = (await linesFor(id)).length;
  assert.ok(n > 5);
  assert.equal((await get(id)).draft!.by, "Fitwise");
  assert.equal((await get(id)).status, "requested", "a person finishes it");
  assert.equal((await linesFor(bare)).length, 0);
  assert.equal((await db.select().from(autoRuns).where(and(eq(autoRuns.studioId, studioId), like(autoRuns.key, `idea:draft:${id}%`)))).length, 1);
  assert.ok((await db.select().from(notifications).where(and(eq(notifications.studioId, studioId), like(notifications.title, "Check the draft%")))).some((x) => x.userId === A.eva.userId));
  assert.ok(!(await db.select().from(activities).where(eq(activities.studioId, studioId))).some((x) => /AED/.test(x.body ?? "") && /draft/.test(x.body ?? "")), "no amount in the lead's history");
});
it("two at once make one draft", async () => {
  const id = await ask("Twice", "6 desks");
  const r = await Promise.allSettled([draftQuote(A.eva, id), draftQuote(A.olga, id)]);
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal((await linesFor(id)).length, (await get(id)).draft!.lines.length);
});
