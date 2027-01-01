/** The 3D room from the salesperson's screen to the client's yes, against a real database. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { clients, leads, materials, memberships, notifications, quotationLines, quotations, rooms, studioSettings, studios, users, type Role } from "@/db/schema";
import { starterProducts } from "@/lib/library";
import { STARTER_MATERIALS } from "@/lib/materials";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import * as svc from "@/lib/room-service";
import { roomSchema } from "@/lib/room-schema";
import { importProducts } from "@/lib/studio-service";

const tag = `rooms-${Date.now()}`;
const studioIds: string[] = [];
const userIds: string[] = [];
async function make(name: string, roles: Role[]) {
  const [studio] = await db.insert(studios).values({ name: `${tag} ${name}` }).returning();
  studioIds.push(studio.id);
  await db.insert(studioSettings).values({ studioId: studio.id });
  const actors = {} as Record<Role, Actor>;
  for (const role of roles) {
    const [u] = await db.insert(users).values({ email: `${tag}-${name}-${role}@example.test`, name: role, passwordHash: "x" }).returning();
    userIds.push(u.id);
    await db.insert(memberships).values({ userId: u.id, studioId: studio.id, role });
    actors[role] = { studioId: studio.id, userId: u.id, name: u.name, role };
  }
  await svc.importMaterials(actors.owner, STARTER_MATERIALS);
  await importProducts(actors.owner, starterProducts(40));
  const [client] = await db.insert(clients).values({ studioId: studio.id, name: "Noor" }).returning();
  const lead = async () => (await db.insert(leads).values({ studioId: studio.id, clientId: client.id, title: "Villa", projectType: "villa", stage: "design", ownerId: actors.salesperson?.userId ?? null }).returning())[0].id;
  return { id: studio.id, actors, lead };
}
let a: Awaited<ReturnType<typeof make>>;
let b: Awaited<ReturnType<typeof make>>;
before(async () => {
  a = await make("A", ["owner", "salesperson", "sales_manager", "estimator", "surveyor"]);
  b = await make("B", ["owner"]);
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, studioIds));
  await db.delete(users).where(inArray(users.id, userIds));
  await db.$client.end();
});
const get = async (id: string) => (await db.select().from(rooms).where(eq(rooms.id, id)))[0];

it("goes from a ready-made room to the client's yes and a priced quotation", async () => {
  const { salesperson, owner, estimator } = a.actors;
  const leadId = await a.lead();
  const id = await svc.createRoom(salesperson, { name: "Living room", leadId, scene: "living" });
  let room = await get(id);
  assert.ok(room.data.items.length >= 8 && roomSchema.parse(room.data));
  assert.equal(await svc.roomByToken(room.token), null, "closed until it is shared");

  const seen = await svc.saveRoom(salesperson, id, room.updatedAt.toISOString(), { name: "Living room", data: { ...room.data, priceFinishes: true } });
  await assert.rejects(svc.saveRoom(owner, id, room.updatedAt.toISOString(), { name: "x", data: room.data }), /else changed/);
  await assert.rejects(svc.saveRoom(salesperson, id, seen, { name: "x", data: room.data, rates: room.rates }), /role/);

  await svc.shareRoom(salesperson, id, true);
  room = await get(id);
  const shared = (await svc.roomByToken(room.token))!;
  const view = await svc.roomView(shared, false);
  assert.ok(Object.values(view.prices).every((p) => p.costFils === 0), "no costs for the client");
  await Promise.all([svc.roomOpened(room.token), svc.roomOpened(room.token)]);
  const news = await db.select().from(notifications).where(eq(notifications.userId, salesperson.userId));
  assert.equal(news.filter((n) => /looking at/.test(n.title)).length, 1);

  const [cloth] = view.mats.filter((m) => m.kind === "fabric" && m.status === "available");
  const data = { ...room.data, items: room.data.items.map((i) => (i.shape === "sofa" ? { ...i, finish: cloth.id } : i)) };
  const twice = await Promise.allSettled([1, 2].map(() => svc.chooseRoom(room.token, { name: "Noor", data })));
  assert.equal(twice.filter((r) => r.status === "fulfilled").length, 1);
  room = await get(id);
  assert.deepEqual([room.chosenBy, room.data.items.find((i) => i.shape === "sofa")!.finish, room.data.priceFinishes], ["Noor", cloth.id, true]);
  const [q] = await db.select().from(quotations).where(eq(quotations.leadId, leadId));
  assert.deepEqual([q.id, q.estimatorId], [room.quotationId, estimator.userId]);
  const lines = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, q.id));
  assert.ok(lines.length >= 8 && lines.every((l) => l.room === "Living room" && l.priceFils >= l.costFils && l.costFils > 0));
  await assert.rejects(svc.saveRoom(salesperson, id, room.updatedAt.toISOString(), { name: "x", data }), /chosen/);
  await assert.rejects(svc.deleteRoom(owner, id), /chosen/);
});

it("replaces only its own lines when a room is quoted again", async () => {
  const leadId = await a.lead();
  const id = await svc.createRoom(a.actors.salesperson, { name: "Majlis", leadId, scene: "majlis" });
  const q = await svc.quoteRoom(a.actors.salesperson, id);
  await db.insert(quotationLines).values({ quotationId: q, position: 99, room: "Extra", name: "Typed by hand", trade: "other", unit: "pcs", quantity: 1, costFils: 100, priceFils: 200 });
  const before = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, q));
  assert.equal(await svc.quoteRoom(a.actors.salesperson, id), q);
  const after = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, q));
  assert.equal(after.length, before.length);
  assert.ok(after.some((l) => l.name === "Typed by hand"));
});

it("keeps other studios and other roles out", async () => {
  const id = await svc.createRoom(a.actors.salesperson, { name: "Private", leadId: await a.lead(), scene: "empty" });
  const room = await get(id);
  assert.equal(await svc.getRoom(b.actors.owner, id), null);
  const [theirs] = await svc.listMaterials(b.id);
  const tries: Record<string, () => Promise<unknown>> = {
    "save from another studio": () => svc.saveRoom(b.actors.owner, id, room.updatedAt.toISOString(), { name: "x", data: room.data }),
    "another studio's material": () => svc.saveRoom(a.actors.salesperson, id, room.updatedAt.toISOString(), { name: "x", data: { ...room.data, floor: theirs.id } }),
    "a surveyor": () => svc.createRoom(a.actors.surveyor, { name: "x", leadId: null, scene: "empty" }),
    "another studio's lead": async () => svc.createRoom(b.actors.owner, { name: "x", leadId: room.leadId, scene: "empty" }),
    "materials as sales": () => svc.importMaterials(a.actors.salesperson, STARTER_MATERIALS.slice(0, 1)),
    "choosing an unshared room": () => svc.chooseRoom(room.token, { name: "x", data: room.data }),
  };
  for (const [name, go] of Object.entries(tries)) await assert.rejects(go, ProcurementError, name);
  await assert.rejects(async () => roomSchema.parse({ ...room.data, items: Array.from({ length: 201 }, () => ({})) }));
});

it("warns the designer when a finish they used runs out", async () => {
  const id = await svc.createRoom(a.actors.salesperson, { name: "Bedroom", leadId: null, scene: "bedroom" });
  const used = (await get(id)).data.units[0].finish!;
  const [m] = await db.select().from(materials).where(eq(materials.id, used));
  await svc.saveMaterial(a.actors.estimator, used, { ...m, status: "unavailable" });
  const news = await db.select().from(notifications).where(eq(notifications.userId, a.actors.salesperson.userId));
  assert.ok(news.some((n) => /not available/.test(n.title) && n.href === `/experience/rooms/${id}`));
});
