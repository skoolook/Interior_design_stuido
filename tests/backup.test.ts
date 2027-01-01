/** Saving a whole studio and putting it back, against a real database. */
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";
import { eq, inArray, like } from "drizzle-orm";
import { db } from "@/db";
import { clients, designFiles, leads, memberships, products, quotationLines, quotations, rooms, studioSettings, studios, tasks, users, type Role } from "@/db/schema";
import { sweep } from "@/lib/automation-service";
import { backupStream, backupTables, deleteStudio, restoreBackup } from "@/lib/backup-service";
import type { Actor } from "@/lib/procurement-service";

const tag = `backup-${Date.now()}`;
let dir = "";
let a: Actor, seller: Actor, stranger: Actor;
const file = Buffer.from([0, 1, 2, 255, 254, 10, 13, 92, 34]);
const person = async (name: string, studioId: string, role: Role): Promise<Actor> => {
  const [u] = await db.insert(users).values({ email: `${tag}-${name}@example.test`, name, passwordHash: "x" }).returning();
  await db.insert(memberships).values({ userId: u.id, studioId, role });
  return { studioId, userId: u.id, name, role };
};
const save = async (who: Actor) => {
  const bits: Buffer[] = [];
  for await (const b of backupStream(who)) bits.push(b as Buffer);
  return Buffer.concat(bits);
};
const put = async (bytes: Buffer, userId: string) => {
  const path = join(dir, `${Math.random()}`);
  await writeFile(path, bytes);
  return restoreBackup({ id: userId }, path);
};
let quoteToken = "";
before(async () => {
  dir = await mkdtemp(join(tmpdir(), "backup-test-"));
  const [s, other] = await db.insert(studios).values([{ name: `${tag} A` }, { name: `${tag} B` }]).returning();
  await db.insert(studioSettings).values({ studioId: s.id, accountsKeyHash: tag, enquiryToken: tag, minQuotes: 7 });
  a = await person("owner", s.id, "owner");
  seller = await person("seller", s.id, "salesperson");
  stranger = await person("stranger", other.id, "owner");
  const [c] = await db.insert(clients).values({ studioId: s.id, name: "Noor \"النور\" \\ line\nbreak" }).returning();
  const [l] = await db.insert(leads).values({ studioId: s.id, clientId: c.id, title: "Villa", projectType: "villa", ownerId: seller.userId }).returning();
  const [p] = await db.insert(products).values({ studioId: s.id, code: "X-1", name: "Sofa", trade: "furniture", unit: "pcs", costFils: 100_01, priceFils: 200_02 }).returning();
  const [q] = await db.insert(quotations).values({ studioId: s.id, leadId: l.id, number: "Q-1", token: `${tag}-q` }).returning();
  quoteToken = q.token!;
  await db.insert(quotationLines).values({ quotationId: q.id, position: 0, productId: p.id, name: "Sofa", trade: "furniture", unit: "pcs", quantity: 2.125, costFils: 100_01, priceFils: 200_02 });
  await db.insert(rooms).values({ studioId: s.id, leadId: l.id, name: "Room", token: `${tag}-r`, createdById: seller.userId, data: { items: [{ productId: p.id }] } as never, rates: {} as never });
  await db.insert(designFiles).values({ studioId: s.id, leadId: l.id, kind: "drawing", name: "plan.pdf", revision: 1, contentType: "application/pdf", size: file.length, data: file, uploadedById: a.userId });
  await db.insert(clients).values({ studioId: other.id, name: "Secret of B" });
});
after(async () => {
  await db.delete(studios).where(like(studios.name, `${tag}%`));
  await db.delete(users).where(inArray(users.id, [a, seller, stranger].map((x) => x.userId)));
  await rm(dir, { recursive: true });
  await db.$client.end();
});

it("covers every table of a studio", () => {
  const names = backupTables().map((t) => t.name);
  assert.equal(names[0], "studios");
  assert.equal(new Set(names).size, names.length);
  for (const n of ["leads", "quotation_lines", "receipt_lines", "rfq_quote_lines", "rooms", "photos", "design_files", "supplier_invoices", "client_payments"]) assert.ok(names.includes(n), n);
});

it("puts everything back beside the original", async () => {
  const bytes = await save(a);
  const text = gunzipSync(bytes).toString();
  assert.ok(!text.includes("Secret of B"), "nothing from another studio");
  assert.ok(!text.includes("password_hash"), "no passwords");
  const r = await put(bytes, a.userId);
  assert.notEqual(r.studioId, a.studioId);
  assert.deepEqual(r.missing, []);
  const [l] = await db.select().from(leads).where(eq(leads.studioId, r.studioId));
  assert.equal(l.ownerId, seller.userId, "the lead keeps its salesperson");
  const [c] = await db.select().from(clients).where(eq(clients.studioId, r.studioId));
  assert.equal(c.name, "Noor \"النور\" \\ line\nbreak");
  assert.equal(l.clientId, c.id);
  const [p] = await db.select().from(products).where(eq(products.studioId, r.studioId));
  assert.equal(p.costFils, 100_01);
  const [room] = await db.select().from(rooms).where(eq(rooms.studioId, r.studioId));
  assert.equal((room.data as unknown as { items: { productId: string }[] }).items[0].productId, p.id, "the room points at the new product");
  const [q] = await db.select().from(quotations).where(eq(quotations.studioId, r.studioId));
  assert.notEqual(q.token, quoteToken, "the original keeps its link");
  const [line] = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, q.id));
  assert.deepEqual([line.productId, Number(line.quantity)], [p.id, 2.125]);
  const [f] = await db.select().from(designFiles).where(eq(designFiles.studioId, r.studioId));
  assert.deepEqual(Buffer.from(f.data), file);
  const [st] = await db.select().from(studioSettings).where(eq(studioSettings.studioId, r.studioId));
  assert.deepEqual([st.minQuotes, st.accountsKeyHash], [7, null]);
  const team = await db.select().from(memberships).where(eq(memberships.studioId, r.studioId));
  assert.deepEqual(team.map((m) => m.role).sort(), ["owner", "salesperson"]);
  assert.equal((await db.select().from(leads).where(eq(leads.studioId, a.studioId))).length, 1, "the original is as it was");
});

it("doesn't pull people into a studio of someone they don't work with", async () => {
  const r = await put(await save(a), stranger.userId);
  assert.deepEqual(r.missing.map((m) => m.name).sort(), ["owner", "seller"]);
  const team = await db.select().from(memberships).where(eq(memberships.studioId, r.studioId));
  assert.deepEqual(team.map((m) => m.userId), [stranger.userId]);
  assert.equal((await db.select().from(leads).where(eq(leads.studioId, r.studioId)))[0].ownerId, null);
});

it("keeps clients' links working when the original is gone", async () => {
  const bytes = await save(a);
  await db.update(quotations).set({ token: `${tag}-moved` }).where(eq(quotations.token, quoteToken));
  const r = await put(bytes, a.userId);
  assert.equal((await db.select().from(quotations).where(eq(quotations.studioId, r.studioId)))[0].token, quoteToken);
});

it("refuses files that were changed, cut off or made elsewhere, and leaves nothing behind", async () => {
  const bytes = await save(a);
  const text = gunzipSync(bytes).toString();
  const count = async () => (await db.select({ id: studios.id }).from(studios).where(like(studios.name, `${tag}%`))).length;
  const n = await count();
  const lines = text.trimEnd().split("\n");
  for (const bad of [gzipSync(text.replace("Villa", "Villo")), gzipSync(lines.slice(0, -1).join("\n")), gzipSync(text + '["clients",{}]\n'), bytes.subarray(0, bytes.length / 2), Buffer.from("hello"), Buffer.alloc(0), gzipSync("{}")])
    await assert.rejects(put(Buffer.from(bad), a.userId), /isn't a complete Fitwise backup/);
  assert.equal(await count(), n);
});

it("is for owners only", () => {
  assert.throws(() => backupStream(seller), /Your role can't do that/);
});

it("reminds the owner, once, until a copy is saved", async () => {
  const mine = () => db.select().from(tasks).where(eq(tasks.studioId, a.studioId));
  await db.update(studioSettings).set({ backedUpAt: new Date(Date.now() - 9 * 86_400_000) }).where(eq(studioSettings.studioId, a.studioId));
  await sweep(a.studioId);
  await sweep(a.studioId);
  const got = (await mine()).filter((t) => t.autoKey?.startsWith("backup:"));
  assert.deepEqual(got.map((t) => [t.assigneeId, t.title, !!t.doneAt]), [[a.userId, "Save a copy of your data", false]]);
  await save(a);
  await new Promise((ok) => setTimeout(ok, 150));
  assert.ok((await mine()).find((t) => t.autoKey?.startsWith("backup:"))!.doneAt, "saving ticks it off");
  await sweep(a.studioId);
  assert.equal((await mine()).filter((t) => t.autoKey?.startsWith("backup:")).length, 1);
});

it("deletes a studio only with its name, a fresh copy and another one to go to", async () => {
  const r = await put(await save(a), a.userId);
  const copy = { ...a, studioId: r.studioId };
  const [s] = await db.select().from(studios).where(eq(studios.id, r.studioId));
  await assert.rejects(deleteStudio({ ...seller, studioId: r.studioId }, s.name), /Only the owner/);
  await assert.rejects(deleteStudio(copy, "something else"), /exactly/);
  await db.update(studioSettings).set({ backedUpAt: new Date(Date.now() - 3 * 86_400_000) }).where(eq(studioSettings.studioId, r.studioId));
  await assert.rejects(deleteStudio(copy, s.name), /Download a backup/);
  await db.update(studioSettings).set({ backedUpAt: new Date() }).where(eq(studioSettings.studioId, r.studioId));
  const { next } = await deleteStudio(copy, s.name);
  assert.notEqual(next, r.studioId);
  assert.equal((await db.select().from(leads).where(eq(leads.studioId, r.studioId))).length, 0);
  assert.equal((await db.select().from(leads).where(eq(leads.studioId, a.studioId))).length, 1, "the other studio is untouched");
  const lone = await person("lone", (await db.insert(studios).values({ name: `${tag} C` }).returning())[0].id, "owner");
  await db.insert(studioSettings).values({ studioId: lone.studioId, backedUpAt: new Date() });
  await assert.rejects(deleteStudio(lone, `${tag} C`), /only studio/);
  await db.delete(users).where(eq(users.id, lone.userId));
});
