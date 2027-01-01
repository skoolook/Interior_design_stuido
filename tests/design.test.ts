/** What goes with what, ready rooms for a lead, approvals and design files. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { approvals, clients, designFiles, leads, memberships, notifications, products, projectTypeEnum, quotations, studioSettings, studios, users, type Role } from "@/db/schema";
import { MAX_DESIGN_BYTES, PLACES, approvalHealth, isDesignFile, usualApprovals, type Place } from "@/lib/approvals";
import * as svc from "@/lib/design-service";
import { SCENE_DATA, starterProducts } from "@/lib/library";
import { STARTER_MATERIALS } from "@/lib/materials";
import { shapeObj } from "@/lib/obj";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import { linePicture } from "@/lib/quotes";
import { importMaterials, suggest, plannerPieces, suggestRooms } from "@/lib/room-service";
import { SHAPES } from "@/lib/shapes";
import * as studio from "@/lib/studio-service";
import { SEGMENTS, segmentOf } from "@/lib/segments";
import { goesWith, seats } from "@/lib/suggest";

const D = today();
const tag = `design-${Date.now()}`;
const studioIds: string[] = [];
const userIds: string[] = [];
async function make(name: string, roles: Role[]) {
  const [s] = await db.insert(studios).values({ name: `${tag} ${name}` }).returning();
  studioIds.push(s.id);
  await db.insert(studioSettings).values({ studioId: s.id });
  const actors = {} as Record<Role, Actor>;
  for (const role of roles) {
    const [u] = await db.insert(users).values({ email: `${tag}-${name}-${role}@example.test`, name: role, passwordHash: "x" }).returning();
    userIds.push(u.id);
    await db.insert(memberships).values({ userId: u.id, studioId: s.id, role });
    actors[role] = { studioId: s.id, userId: u.id, name: u.name, role };
  }
  const [client] = await db.insert(clients).values({ studioId: s.id, name: "Noor" }).returning();
  const lead = async (own = true, stage: "design" | "won" = "design") => (await db.insert(leads).values({ studioId: s.id, clientId: client.id, title: "Café", projectType: "f_and_b", stage, ownerId: own ? (actors.salesperson?.userId ?? null) : null }).returning())[0].id;
  return { id: s.id, actors, lead };
}
let a: Awaited<ReturnType<typeof make>>;
let b: Awaited<ReturnType<typeof make>>;
before(async () => {
  [a, b] = await Promise.all([make("A", ["owner", "salesperson", "sales_manager", "estimator", "designer", "surveyor", "partner"]), make("B", ["owner"])]);
  await studio.importProducts(a.actors.owner, starterProducts(40));
  await importMaterials(a.actors.owner, STARTER_MATERIALS);
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, studioIds));
  await db.delete(users).where(inArray(users.id, userIds));
  await db.$client.end();
});
const product = async (code: string) => (await db.select().from(products).where(and(eq(products.studioId, a.id), eq(products.code, code))))[0];

// Rules ----------------------------------------------------------------------------

it("finds something in the library for every idea of what goes with what", () => {
  const all = starterProducts(40).filter((p) => p.showcase);
  const categories = [...new Set(all.map((p) => p.category!))];
  let ideas = 0;
  for (const category of categories)
    for (const w of goesWith([{ room: "", category, name: "x", quantity: 1 }], 99)) {
      ideas++;
      const hit = all.some((p) => p.category === w.category && w.words.split(" ").every((x) => `${p.name} ${p.code} ${p.category}`.toLowerCase().includes(x)));
      assert.ok(hit, `${category} → ${w.category} "${w.words}"`);
    }
  assert.ok(ideas > 60);
});

it("suggests only what a room is missing", () => {
  const table = { room: "Dining", category: "Dining tables", name: "Dining table, 2400 mm", quantity: 1 };
  const [chairs] = goesWith([table]);
  assert.deepEqual([chairs.category, chairs.quantity, chairs.room], ["Dining chairs", 8, "Dining"]);
  assert.ok(!goesWith([table, { room: "Dining", category: "Dining chairs", name: "Chair", quantity: 8 }]).some((w) => w.category === "Dining chairs"));
  assert.ok(goesWith([table, { room: "Garden", category: "Dining chairs", name: "Chair", quantity: 8 }]).some((w) => w.category === "Dining chairs"), "chairs in another room don't count");
  const desks = goesWith([{ room: "", category: "Workstations", name: "Bench workstation, 4 people, 2800 mm", quantity: 3 }, { room: "", category: "Workstations", name: "Bench workstation, 6 people, 4200 mm", quantity: 1 }]);
  assert.equal(desks.find((w) => w.category === "Office chairs")!.quantity, 18);
  assert.deepEqual(["Round dining table, 1200 mm", "Dining table, 1600 mm", "Meeting table"].map(seats), [6, 4, 4]);
  assert.deepEqual(goesWith([]), []);
});

it("has a complete room for every kind of job, with everything inside the walls", () => {
  for (const type of projectTypeEnum.enumValues) assert.ok(SEGMENTS[segmentOf({ segment: null, projectType: type, budgetMinAed: null, budgetMaxAed: null, areaSqft: null })].rooms.length >= 1, type);
  const size = new Map(starterProducts(40).map((p) => [p.code, p]));
  for (const [name, s] of Object.entries(SCENE_DATA))
    for (const [code, x, z, turn = 0] of s.items) {
      const p = size.get(code)!;
      const [w, d] = Math.abs(turn % 180) === 90 ? [p.depthMm!, p.widthMm!] : [p.widthMm!, p.depthMm!];
      assert.ok(x - w / 2 >= -1 && x + w / 2 <= s.room[0] + 1 && z - d / 2 >= -1 && z + d / 2 <= s.room[1] + 1, `${name}: ${code} at ${x}, ${z}`);
    }
});

it("lists fire safety approvals for every place and kind of job", () => {
  for (const place of Object.keys(PLACES) as Place[])
    for (const type of projectTypeEnum.enumValues) {
      const list = usualApprovals(place, type);
      assert.equal(new Set(list.map((x) => x.name)).size, list.length);
      assert.equal(list.filter((x) => x.authority === PLACES[place].fire).length, 4, `${place} ${type}`);
      assert.ok(list.every((x) => x.docs.length));
    }
  const names = (t: "f_and_b" | "villa") => usualApprovals("dubai", t).map((x) => x.name);
  assert.ok(names("f_and_b").includes("Food premises layout") && !names("villa").includes("Food premises layout"));
});

it("knows when work may start", () => {
  const row = (status: "approved" | "todo" | "not_needed", stage: "start" | "handover" = "start", expiresOn: string | null = null) => ({ status, stage, expiresOn });
  assert.deepEqual([approvalHealth([row("approved"), row("not_needed"), row("todo", "handover")], D)].map((h) => [h.total, h.done, h.toStart, h.toHandover]), [[2, 1, 0, 1]]);
  assert.equal(approvalHealth([row("approved", "start", D)], D).toStart, 0, "still good on its last day");
  assert.deepEqual([approvalHealth([row("approved", "start", addDays(D, -1))], D)].map((h) => [h.expired, h.toStart, h.done]), [[1, 1, 0]]);
});

it("accepts design files by their content, not their name", () => {
  const f = (name: string, text: string) => isDesignFile(name, Buffer.from(text, "latin1"));
  assert.ok(f("a.glb", "glTF\x02\0\0\0") && f("a.dwg", "AC1032\0") && f("a.step", "ISO-10303-21;") && f("plan.DXF", "0\nSECTION\n") && f("a.obj", "# x\nv 0 0 0\n"));
  assert.ok(!f("a.glb", "<html><script>") && !f("a.dwg", "MZ\x90") && !f("a.html", "<html>") && !f("a.exe", "MZ") && !f("noending", "glTF"));
  const obj = shapeObj("Sofa", "sofa", 2200, 950, 800);
  assert.ok(f("sofa.obj", obj));
  const points = obj.split("\n").filter((l) => l.startsWith("v ")).length;
  for (const shape of Object.keys(SHAPES)) assert.ok(!/NaN|Infinity/.test(shapeObj("x", shape, 900, 500, 900)), shape);
  for (const l of obj.split("\n").filter((x) => x.startsWith("f "))) assert.ok(l.split(" ").slice(1).every((n) => Number(n) >= 1 && Number(n) <= points));
});

it("pictures a line from its product, or from its words and size", () => {
  const line = { name: "Wardrobe 1", spec: "1800 × 600 × 2400 mm, Oak", trade: "joinery" as const, labour: false };
  assert.deepEqual([linePicture(line)!.shape, linePicture(line)!.heightMm], ["cabinet", 2400]);
  assert.equal(linePicture({ ...line, labour: true }), null);
  assert.equal(linePicture(line, { imageUrl: "/photo/x", shape: null, widthMm: null, depthMm: null, heightMm: null })!.imageUrl, "/photo/x");
});

// Against the database -----------------------------------------------------------------

it("suggests from the studio's own catalogue, its favourites first, and never leaks costs", async () => {
  const sofa = await product("SOF-3-2200");
  const found = await suggest(a.id, [{ room: "Living", productId: sofa.id, quantity: 1 }], false);
  assert.ok(found.length >= 5 && found.every((f) => f.picks.length && f.room === "Living"));
  assert.ok(found.flatMap((f) => f.picks).every((p) => p.costFils === 0 && p.priceFils > 0));
  assert.ok((await suggest(a.id, [{ room: "", productId: sofa.id, quantity: 1 }], true))[0].picks[0].costFils > 0);
  assert.deepEqual(await suggest(b.id, [{ room: "", productId: sofa.id, quantity: 1 }], true), [], "not across studios");

  const favourite = await product("COF-LFT-1100");
  for (let n = 0; n < 2; n++) {
    const id = await studio.requestQuote(a.actors.salesperson, await a.lead(), { brief: null, neededOn: null });
    const [q] = await db.select().from(quotations).where(eq(quotations.id, id));
    await studio.saveQuote(a.actors.estimator, id, q.updatedAt.toISOString(), { discountPct: 0, validUntil: null, paymentTerms: null, notes: null, lines: [{ productId: favourite.id, room: null, name: "x", spec: null, trade: "furniture", labour: false, optional: false, unit: "pcs", quantity: 1, costFils: 1, priceFils: 2 }] });
  }
  const coffee = (await suggest(a.id, [{ room: "", productId: sofa.id, quantity: 1 }], false)).find((f) => f.category === "Coffee and side tables")!;
  assert.deepEqual([coffee.picks[0].id, coffee.picks[0].often], [favourite.id, true]);
});

it("prices ready rooms for a lead, and shows none to a studio without the library", async () => {
  const rooms = await suggestRooms(a.id, "restaurant", "mid");
  assert.ok(rooms.length === 3 && rooms.every((r) => r.priceFils > 500_000));
  const codes = new Map((await plannerPieces(a.id)).map((p) => [p.id, p.code]));
  assert.ok(rooms.every((r) => !r.data.items.some((i) => /^(WRK|EXE|MTG)-/.test(codes.get(i.productId!)!))), "no desks in a restaurant");
  assert.deepEqual(await suggestRooms(b.id, "restaurant", "mid"), []);
});

it("lets sales ask for an item without disturbing the estimator's work", async () => {
  const { salesperson, estimator, surveyor } = a.actors;
  const id = await studio.requestQuote(salesperson, await a.lead(), { brief: "Warm", neededOn: null });
  const before = (await db.select().from(quotations).where(eq(quotations.id, id)))[0];
  const { id: productId } = await product("DEC-RUG-3000");
  await studio.askForProduct(salesperson, id, { productId, quantity: 2, room: "Living" });
  await assert.rejects(studio.askForProduct(salesperson, id, { productId, quantity: 2, room: "Living" }), /already/);
  await assert.rejects(studio.askForProduct(surveyor, id, { productId, quantity: 1, room: null }), /role/);
  const now = (await db.select().from(quotations).where(eq(quotations.id, id)))[0];
  assert.match(now.brief!, /^Warm\nAdd 2 pcs Area rug, 3000 mm in Living$/);
  assert.equal(now.updatedAt.getTime(), before.updatedAt.getTime(), "an open editor can still save");
  assert.ok((await db.select().from(notifications).where(eq(notifications.userId, estimator.userId))).some((n) => /Add 2 pcs/.test(n.title)));
});

it("runs an approval from the list to approved", async () => {
  const { owner, salesperson, designer, surveyor, partner } = a.actors;
  const leadId = await a.lead();
  const n = await svc.startApprovals(designer, leadId, "dubai");
  assert.ok(n >= 9);
  assert.equal(await svc.startApprovals(designer, leadId, "dubai"), 0, "twice adds nothing");
  const rows = await svc.listApprovals(owner, leadId);
  const fire = rows.find((r) => r.name === "Fire and life safety drawings")!;
  assert.equal(fire.authority, "Dubai Civil Defence");
  const { name, authority, stage, docs } = fire;
  const input = { name, authority, stage, docs: docs.map((d) => ({ ...d, done: true })), reference: "X-1", submittedOn: null, approvedOn: null, expiresOn: null, note: null, assigneeId: designer.userId };
  await svc.saveApproval(designer, fire.id, null, { ...input, status: "submitted" });
  assert.equal((await svc.listApprovals(owner, leadId)).find((r) => r.id === fire.id)!.submittedOn, D, "today, without typing it");
  await assert.rejects(svc.saveApproval(designer, fire.id, null, { ...input, status: "approved", submittedOn: D, approvedOn: addDays(D, -1) }), /before/);
  await assert.rejects(svc.saveApproval(designer, fire.id, null, { ...input, status: "approved", approvedOn: addDays(D, 1) }), /future/);
  await assert.rejects(svc.saveApproval(designer, fire.id, null, { ...input, status: "submitted", assigneeId: partner.userId }), /team/);
  await assert.rejects(svc.saveApproval(designer, fire.id, null, { ...input, status: "submitted", assigneeId: b.actors.owner.userId }), /team/);
  await svc.saveApproval(designer, fire.id, null, { ...input, status: "approved", submittedOn: D });
  assert.ok((await db.select().from(notifications).where(eq(notifications.userId, salesperson.userId))).some((x) => /life safety drawings: approved/.test(x.title)), "sales is told");
  await assert.rejects(svc.deleteApproval(designer, fire.id), /kept/);

  const board = await svc.approvalBoard(owner);
  assert.equal(board.find((j) => j.id === leadId)!.health.done, 1);
  await assert.rejects(svc.startApprovals(surveyor, leadId, "dubai"), /role/);
  await assert.rejects(svc.saveApproval(b.actors.owner, fire.id, null, { ...input, status: "todo" }), /not found/);
  assert.deepEqual([await svc.designJob(b.actors.owner, leadId), await svc.designJob(partner, leadId), await svc.designJob(surveyor, leadId)], [null, null, null]);
  const others = await a.lead(false);
  assert.equal(await svc.designJob(salesperson, others), null, "a salesperson sees only their own jobs");
  await assert.rejects(svc.startApprovals(salesperson, others, "dubai"), /not found/);
  assert.ok(await svc.designJob(surveyor, await a.lead(false, "won")), "site staff see running jobs");
});

it("keeps every revision of a file, and lets only the right people at it", async () => {
  const { owner, salesperson, designer, estimator, surveyor } = a.actors;
  const leadId = await a.lead();
  await svc.startApprovals(designer, leadId, "dubai");
  const [permit] = await svc.listApprovals(designer, leadId);
  const obj = Buffer.from(shapeObj("Desk", "desk", 1400, 700, 750));
  const add = (name: string, data = obj, approvalId?: string) => svc.addDesignFile(designer, { leadId, approvalId }, { kind: "model", name, data });
  // Two at once must not share a revision number.
  const ids = await Promise.all([add("Desk.obj"), add("desk.OBJ")]);
  assert.deepEqual((await svc.jobFiles(owner, leadId)).map((f) => f.revision).sort(), [1, 2]);
  await assert.rejects(add("Desk.obj", Buffer.from("<html>")), /Upload/);
  await assert.rejects(add("Desk.obj", Buffer.alloc(MAX_DESIGN_BYTES + 1)), /25 MB/);
  await assert.rejects(svc.addDesignFile(surveyor, { leadId }, { kind: "photo", name: "x.obj", data: obj }), /role/);
  const other = await a.lead();
  await assert.rejects(svc.addDesignFile(designer, { leadId: other, approvalId: permit.id }, { kind: "model", name: "x.obj", data: obj }), /Approval/);

  assert.ok(await svc.getDesignFile(salesperson, ids[0]));
  for (const who of [b.actors.owner, surveyor, a.actors.partner]) assert.equal(await svc.getDesignFile(who, ids[0]), null, who.role);
  assert.ok((await svc.fileData(ids[0]))!.equals(obj));

  const proof = await add("Permit.obj", obj, permit.id);
  await assert.rejects(svc.deleteDesignFile(estimator, proof), /./, "evidence stays unless its owner or a manager removes it");
  await svc.deleteDesignFile(owner, proof);
  await svc.deleteDesignFile(designer, ids[0]);
  assert.equal((await db.select({ id: designFiles.id }).from(designFiles).where(eq(designFiles.leadId, leadId))).length, 1);
  await svc.deleteApproval(designer, permit.id);
  assert.equal((await db.select().from(approvals).where(eq(approvals.id, permit.id))).length, 0);
});

it("shows which products still need a fire certificate", async () => {
  const { salesperson, estimator, designer } = a.actors;
  const leadId = await a.lead();
  assert.deepEqual(await svc.certificatesNeeded(a.id, leadId), []);
  const id = await studio.requestQuote(salesperson, leadId, { brief: null, neededOn: null });
  const [q] = await db.select().from(quotations).where(eq(quotations.id, id));
  const [panel, lamp] = await Promise.all([product("PNL-FLU-600x2700"), product("LGT-FLR")]);
  const line = (p: typeof panel) => ({ productId: p.id, room: null, name: p.name, spec: null, trade: p.trade, labour: false, optional: false, unit: "pcs", quantity: 1, costFils: 1, priceFils: 2 });
  await studio.saveQuote(estimator, id, q.updatedAt.toISOString(), { discountPct: 0, validUntil: null, paymentTerms: null, notes: null, lines: [line(panel), line(panel), line(lamp)] });
  assert.deepEqual((await svc.certificatesNeeded(a.id, leadId)).map((c) => [c.id, c.fileId]), [[panel.id, null]]);
  const file = { kind: "fire_certificate" as const, name: "Certificate.pdf", data: Buffer.from("%PDF-1.4 test") };
  await assert.rejects(svc.addDesignFile(designer, { productId: panel.id }, file), /./, "designers don't manage the catalogue");
  const fileId = await svc.addDesignFile(estimator, { productId: panel.id }, file);
  assert.equal((await svc.certificatesNeeded(a.id, leadId))[0].fileId, fileId);
});
