/** What the studio makes itself: never bought as well, counted in the job's cost, and on site when a truck brought it. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { buildHours, builds, clients, hauls, leads, memberships, moveRules, procurementItems, procurementProjects, products, stockMoves, studios, studioSettings, tasks, trips, users, type Role } from "@/db/schema";
import * as mv from "@/lib/move-service";
import { addDays, today } from "@/lib/procurement";
import { getSchedule, listProjects } from "@/lib/procurement-data";
import * as svc from "@/lib/procurement-service";
import { moveStock } from "@/lib/studio-service";
import { jobShare, paceOf } from "@/lib/workshop";
import * as shop from "@/lib/workshop-service";

const tag = `shop-${Date.now()}`, D = today(), U = {} as Record<"owner" | "project_manager" | "surveyor" | "designer" | "salesperson", svc.Actor>;
let S = "", job = "";
const add = async (name: string, budget = 5_000, quantity = 1) => {
  await svc.addItems(U.project_manager, job, [{ name, quantity, unit: "pcs", trade: "joinery", room: null, spec: null, budgetRateFils: budget * 100, requiredOn: addDays(D, 14), leadTimeDays: null, wastagePct: 0 }]);
  return (await db.select().from(procurementItems).where(and(eq(procurementItems.leadId, job), eq(procurementItems.name, name))))[0].id;
};
const start = async (name: string, hours = 10, boards = 0) => { const itemId = await add(name); const [id] = await shop.startBuilds(U.project_manager, job, [{ itemId, minutes: hours * 60, materialsFils: boards * 100 }], addDays(D, 7), null); return { itemId, id }; };
const row = async (id: string) => (await db.select().from(builds).where(eq(builds.id, id)))[0];
const line = async (itemId: string) => (await getSchedule(job)).find((i) => i.id === itemId)!;
const spent = () => svc.committedNet(db, job);
before(async () => {
  [{ id: S }] = await db.insert(studios).values({ name: tag }).returning();
  await db.insert(studioSettings).values({ studioId: S });
  for (const role of ["owner", "project_manager", "surveyor", "designer", "salesperson"] as const) {
    const [u] = await db.insert(users).values({ name: role, email: `${tag}-${role}@example.test`, passwordHash: "x" }).returning();
    await db.insert(memberships).values({ userId: u.id, studioId: S, role: role as Role });
    U[role] = { studioId: S, userId: u.id, name: role, role };
  }
  const [c] = await db.insert(clients).values({ studioId: S, name: "Client" }).returning();
  [{ id: job }] = await db.insert(leads).values({ studioId: S, clientId: c.id, title: "Sample villa", projectType: "villa", stage: "won", wonValueAed: 500_000, ownerId: U.salesperson.userId }).returning();
  await db.insert(procurementProjects).values({ leadId: job, studioId: S, budgetFils: 50_000_00, siteAddress: "Sample street, Mirdif, Dubai" });
  await db.insert(moveRules).values({ studioId: S, factory: "Sample workshop, Al Quoz, Dubai", yard: "Sample yard, Al Quoz, Dubai" });
});
after(async () => {
  await db.delete(studios).where(eq(studios.id, S));
  await db.delete(users).where(inArray(users.id, Object.values(U).map((u) => u.userId)));
  await db.$client.end();
});

it("counts the plan until a piece is made, and then what it really took", () => {
  const b = { stage: "making" as const, plannedMinutes: 600, rateFils: 100_00, plannedMaterialsFils: 500_00, labourFils: 0, takenFils: 0 };
  assert.equal(jobShare(b), 1_500_00);
  assert.equal(jobShare({ ...b, labourFils: 400_00, takenFils: 300_00 }), 1_200_00); // The 300 from the store is counted there.
  assert.equal(jobShare({ ...b, labourFils: 2_000_00 }), 2_000_00);
  assert.equal(jobShare({ ...b, stage: "made", labourFils: 400_00, takenFils: 300_00 }), 400_00);
  assert.equal(jobShare({ ...b, stage: "stopped", labourFils: 100_00 }), 100_00);
  assert.equal(paceOf({ stage: "making", dueOn: "2026-01-09", plannedMinutes: 60, minutes: 0 }, "2026-01-10"), "late");
  assert.equal(paceOf({ stage: "making", dueOn: "2026-01-10", plannedMinutes: 17 * 60, minutes: 0 }, "2026-01-10"), "tight");
  assert.equal(paceOf({ stage: "made", dueOn: "2026-01-09", plannedMinutes: 60, minutes: 0 }, "2026-01-10"), "ok");
});
it("asks for the cost of an hour first, and only a manager writes it down", async () => {
  const itemId = await add("Too early");
  await assert.rejects(shop.startBuilds(U.project_manager, job, [{ itemId, minutes: 60, materialsFils: 0 }], D, null), /what an hour/);
  await assert.rejects(shop.setRate(U.project_manager, 100_00), /role/);
  await shop.setRate(U.owner, 100_00);
});
it("takes a piece off the list to buy, and puts it back when it is stopped", async () => {
  const before = await spent(), { itemId, id } = await start("Reception desk", 10, 500);
  const i = await line(itemId);
  assert.deepEqual([i.toOrder, i.made, i.stage, i.unplaced], [0, 1, "ordered", 0]);
  assert.equal((await spent()) - before, 1_500_00);
  await assert.rejects(shop.startBuilds(U.project_manager, job, [{ itemId, minutes: 60, materialsFils: 0 }], D, null), /already ordered/);
  await assert.rejects(svc.deleteItem(U.project_manager, itemId), /workshop's list/);
  await assert.rejects(shop.moveBuild(U.surveyor, id, "stopped", null), /role/);
  await shop.moveBuild(U.project_manager, id, "stopped", null);
  assert.deepEqual([(await line(itemId)).toOrder, (await spent()) - before], [1, 0]);
});
it("counts hours and boards on the job, and only once", async () => {
  const [p] = await db.insert(products).values({ studioId: S, name: "Oak board", code: "OAK-1", trade: "joinery", unit: "sheets", costFils: 150_00, priceFils: 200_00 }).returning();
  await moveStock(U.project_manager, p.id, { kind: "in", quantity: 10, leadId: null, note: null });
  const before = await spent(), { itemId, id } = await start("Console", 10, 600);
  await shop.takeFor(U.project_manager, id, "oak-1", 4);
  assert.equal((await spent()) - before, 1_600_00);
  await shop.addHours(U.surveyor, id, { who: "Worker A", day: D, minutes: 8 * 60 });
  assert.equal((await row(id)).stage, "making");
  assert.equal((await spent()) - before, 1_600_00);
  await shop.addHours(U.surveyor, id, { who: "Worker B", day: D, minutes: 4 * 60 });
  assert.equal((await spent()) - before, 1_800_00);
  await assert.rejects(shop.addHours(U.surveyor, id, { who: "worker a", day: D, minutes: 17 * 60 }), /8 hours on that day/);
  await assert.rejects(shop.addHours(U.designer, id, { who: "X", day: D, minutes: 60 }), /role/);
  await assert.rejects(shop.addHours(U.surveyor, id, { who: "X", day: addDays(D, 1), minutes: 60 }), /future/);
  const [b] = (await shop.workshop(S)).rows.filter((r) => r.id === id);
  assert.deepEqual([b.minutes, b.labourFils, b.takenFils, b.taken[0].n], [720, 1_200_00, 600_00, 4]);
  assert.equal((await listProjects(S)).length, 1);
  assert.equal((await line(itemId)).delivered, 0);
  const [m] = await db.select().from(stockMoves).where(eq(stockMoves.buildId, id));
  assert.equal(m.leadId, job);
});
it("needs hours before it is made, a truck after, and is on site when that unloads", async () => {
  const { itemId, id } = await start("Bar counter");
  await shop.moveBuild(U.surveyor, id, "making", null);
  await assert.rejects(shop.moveBuild(U.surveyor, id, "made", null), /hours it took/);
  await shop.addHours(U.surveyor, id, { who: "Worker C", day: D, minutes: 90 });
  await shop.moveBuild(U.surveyor, id, "made", null);
  const [t] = await db.select().from(tasks).where(eq(tasks.autoKey, `build:${id}`));
  assert.ok(t.doneAt);
  await mv.moves(S); await mv.moves(S);
  const load = async () => db.select().from(hauls).where(eq(hauls.key, `build:${id}`));
  let [h] = await load();
  assert.deepEqual([(await load()).length, h.fromName, h.toName, h.site], [1, "Our workshop", "Sample villa", "to"]);
  // Not right: it goes back, and the truck isn't needed any more.
  await assert.rejects(shop.moveBuild(U.surveyor, id, "making", null), /put right/);
  await shop.moveBuild(U.surveyor, id, "making", "Edge is loose");
  await mv.moves(S);
  assert.equal((await load()).length, 0);
  assert.equal((await db.select().from(tasks).where(eq(tasks.id, t.id)))[0].doneAt, null);
  await shop.moveBuild(U.surveyor, id, "made", null);
  await mv.moves(S);
  [h] = await load();
  await mv.settleTrip(U.project_manager, h.tripId!, { day: h.readyOn, truckId: null, plate: "S 1", driverName: "Driver", driverPhone: null, driverIdNo: null });
  // Its day has come.
  const [trip] = await db.update(trips).set({ day: D }).where(eq(trips.id, h.tripId!)).returning();
  await mv.driverDid(trip.token, `${h.fromName}|${h.fromAddress}`);
  assert.equal((await row(id)).stage, "made");
  await mv.driverDid(trip.token, `${h.toName}|${h.toAddress}`);
  assert.equal((await row(id)).stage, "out");
  assert.deepEqual([(await line(itemId)).delivered, (await line(itemId)).stage], [1, "delivered"]);
  await db.delete(trips).where(eq(trips.studioId, S));
});
it("keeps to the budget unless a manager starts it", async () => {
  const itemId = await add("Grand stair");
  const plan = [{ itemId, minutes: 5_000 * 60, materialsFils: 0 }];
  await assert.rejects(shop.startBuilds(U.project_manager, job, plan, D, null), /over its budget/);
  await assert.rejects(shop.startBuilds(U.owner, job, plan, D, U.designer.userId), /works with the workshop/);
  await assert.rejects(shop.startBuilds(U.salesperson, job, plan, D, null), /role/);
  const [id] = await shop.startBuilds(U.owner, job, plan, D, U.surveyor.userId);
  await shop.moveBuild(U.owner, id, "stopped", null);
});
it("puts a piece on one list when two people press at once, and keeps one day to 24 hours", async () => {
  const itemId = await add("Rush"), plan = [{ itemId, minutes: 60, materialsFils: 0 }];
  const got = await Promise.allSettled(Array.from({ length: 6 }, () => shop.startBuilds(U.project_manager, job, plan, addDays(D, 3), null)));
  assert.equal(got.filter((g) => g.status === "fulfilled").length, 1);
  const [b] = await db.select().from(builds).where(eq(builds.itemId, itemId));
  await Promise.allSettled(Array.from({ length: 6 }, () => shop.addHours(U.surveyor, b.id, { who: "Worker D", day: addDays(D, -1), minutes: 7 * 60 })));
  assert.equal((await db.select().from(buildHours).where(eq(buildHours.buildId, b.id))).length, 3);
});
it("shows another studio nothing", async () => {
  const [b] = await db.select().from(builds).where(eq(builds.studioId, S)).limit(1), other = { ...U.owner, studioId: crypto.randomUUID() };
  await assert.rejects(shop.moveBuild(other, b.id, "making", null), /no longer there/);
  await assert.rejects(shop.takeFor(other, b.id, "OAK-1", 1), /no longer there/);
});
