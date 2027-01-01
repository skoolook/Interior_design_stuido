/** The firm's Excel sheets: made from today's work, and its own lists brought in. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { clientPayments, leads, memberships, milestones, studioSettings, studios, suppliers, tasks, users, type Role } from "@/db/schema";
import { understand } from "@/lib/ask";
import type { StudioContext } from "@/lib/auth";
import { kindOfSheet, readBring, type Enquiry, type Job } from "@/lib/bring";
import { bringEnquiries, bringJobs, bringSuppliers, planOf, stagesLeft } from "@/lib/bring-service";
import { jobHealth } from "@/lib/execution";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import { decisionsOf, reportFile, reportsFor } from "@/lib/report-service";
import { readXlsx, type Sheet } from "@/lib/xlsx";
import { writeXlsx } from "@/lib/xlsx-write";

const tag = `rep-${Date.now()}`, D = today(), U = {} as Record<Role, Actor>, C = {} as Record<Role, StudioContext>;
let S: typeof studios.$inferSelect;
const open = (b: Buffer) => readXlsx(new Uint8Array(b).buffer);
before(async () => {
  [S] = await db.insert(studios).values({ name: `${tag} <Fit & Out>`, trn: "100000000000003", paymentTerms: "50% advance, 40% on delivery, 10% on handover" }).returning();
  await db.insert(studioSettings).values({ studioId: S.id });
  for (const role of ["owner", "salesperson", "surveyor", "buyer", "accountant"] as Role[]) {
    const [u] = await db.insert(users).values({ name: role === "salesperson" ? "Mona Saleh" : role, email: `${tag}-${role}@example.test`, passwordHash: "x" }).returning();
    await db.insert(memberships).values({ userId: u.id, studioId: S.id, role });
    U[role] = { studioId: S.id, userId: u.id, name: u.name, role };
    C[role] = { user: u, studio: S, role, studios: [], covers: [] } as unknown as StudioContext;
  }
});
after(async () => {
  await db.delete(studios).where(eq(studios.id, S.id));
  await db.delete(users).where(inArray(users.id, Object.values(U).map((u) => u.userId)));
  await db.$client.end();
});

const JOBS = [["ABC INTERIORS"], [], ["Sr.", "Job No.", "Client Name", "Project Name", "Location", "Contract Value (AED)", "Amount Received", "Start Date", "Completion Date", "% Completed", "Status"],
  ["1", "J-01", "Noor Trading", "Head office", "Business Bay", "100,000.00", "52,500.00", addDays(D, -40), addDays(D, 40), "0.5", "Ongoing"],
  ["2", "J-02", "Lina", "Villa 12", "Arabian Ranches", "AED 40000", "", addDays(D, -200), addDays(D, -100), "1", "Handed over"],
  ["3", "J-03", "Hold Co", "Shop", "", "9000", "", "", "", "", "Cancelled"], ["4", "J-04", "Big Payer", "Kiosk", "", "1000", "2000", "", "", "0.1", ""], ["", "", "", "Total", "", "150000"]];

it("knows what kind of list a sheet is", () => {
  assert.equal(kindOfSheet(JOBS), "jobs");
  assert.equal(kindOfSheet([["Date", "Client", "Mobile", "Requirement", "Status", "Sales Person"], ["1", "a"]]), "enquiries");
  assert.equal(kindOfSheet([["Supplier Name", "Category", "Contact No", "TRN"], ["a"]]), "suppliers");
  for (const other of [["LPO No.", "Supplier", "Amount", "Date"], ["Invoice No", "Client", "Project", "Amount", "Due date"], ["Client", "Item", "Qty", "Rate"], ["Employee", "Basic salary"], ["Name", "Age"]]) assert.equal(kindOfSheet([other, ["x"]]), null, other.join());
});
it("reads jobs, enquiries and suppliers as firms write them", () => {
  const jobs = readBring(JOBS, "jobs")!;
  assert.deepEqual((jobs.items as Job[]).map((j) => [j.name, j.title, j.valueFils, j.receivedFils, j.progress, j.done, j.type]), [["Noor Trading", "Head office", 10_000_000, 5_250_000, 50, false, "office"], ["Lina", "Villa 12", 4_000_000, 0, 100, true, "villa"], ["Big Payer", "Kiosk", 100_000, 200_000, 10, false, "retail"]]);
  assert.deepEqual(jobs.skipped, [{ who: "Hold Co", why: "cancelled" }]);
  assert.equal((readBring([["Client", "Value", "Progress"], ["a", "500", "45"], ["b", "500", "1"]], "jobs")!.items as Job[])[1].progress, 1, "45 means the column counts to 100");
  const e = readBring([["Date", "Client", "Mobile", "Requirement", "Budget", "Size", "Status", "Sales Person", "Source"], ["05/12/2026", "Omar", "050 123 4567", "Restaurant fit out", "100-150k", "1,200 sqft", "Quotation sent", "Mona", "Insta"], ["", "Sam", "9.71501112233E11", "", "", "", "Won", "", ""]], "enquiries")!;
  const [x] = e.items as Enquiry[];
  assert.deepEqual([x.on, x.budgetAed, x.areaSqft, x.stage, x.type, x.channel], ["2026-12-05", 150_000, 1200, "quoted", "f_and_b", "instagram"]);
  assert.match(e.skipped[0].why, /running jobs/);
  const v = readBring([["Vendor", "Trade", "Lead time"], ["Oak LLC", "Carpentry & doors", "3 weeks"], ["oak llc", "", ""]], "suppliers")!;
  assert.deepEqual([v.items.length, (v.items[0] as { trades: string[]; leadTimeDays: number }).trades, (v.items[0] as { leadTimeDays: number }).leadTimeDays, v.skipped[0].why], [1, ["joinery"], 21, "twice in this list"]);
});
it("plans what is left to be paid and done", () => {
  assert.deepEqual(stagesLeft(10_000_000, 6_000_000, "50% advance, 40% on delivery, 10% on handover", D, addDays(D, 40)).map((s) => [s.netFils, s.dueOn]), [[3_000_000, addDays(D, 7)], [1_000_000, addDays(D, 40)]]);
  assert.deepEqual(stagesLeft(100, 100, null, D, D), []);
  for (const p of [0, 37, 50, 100]) assert.ok(Math.abs(jobHealth(planOf(D, addDays(D, 79), p).map((s) => ({ ...s, blocker: null })), D)!.progress - p) <= 1, String(p));
});
it("brings jobs in with their money, once, and only for managers", async () => {
  const items = readBring(JOBS, "jobs")!.items as Job[];
  for (const r of ["salesperson", "accountant", "buyer"] as Role[]) await assert.rejects(bringJobs(U[r], items, false), /./);
  const two = await Promise.all([bringJobs(U.owner, items, false), bringJobs(U.owner, items, false)]);
  assert.deepEqual(two.map((r) => r.added).sort(), [0, 2]);
  assert.match(two[0].skipped[0].why, /more was received/);
  const [job] = await db.select().from(leads).where(eq(leads.title, "Head office"));
  assert.equal(job.wonValueAed, 100_000);
  const pays = await db.select().from(clientPayments).where(eq(clientPayments.leadId, job.id)).orderBy(asc(clientPayments.position));
  assert.deepEqual(pays.map((p) => [p.netFils, p.vatFils, !!p.paidOn, p.invoiceNo]), [[5_000_000, 250_000, true, null], [4_000_000, 200_000, false, null], [1_000_000, 50_000, false, null]]);
  assert.ok(pays[0].paidOn!.slice(0, 7) < D.slice(0, 7), "money from before never counts for this month");
  assert.equal(jobHealth((await db.select().from(milestones).where(eq(milestones.leadId, job.id))), D)!.progress, 49);
  const [old] = await db.select().from(leads).where(eq(leads.title, "Villa 12"));
  assert.ok(old.handedOverAt);
  const todo = await db.select().from(tasks).where(eq(tasks.studioId, S.id));
  assert.deepEqual(todo.map((t) => t.title), ["Set the buying budget of the job brought in from Excel"], "a job that is half done isn't kicked off again");
  // With VAT in the contract value, the same job is worth less before VAT.
  await bringJobs(U.owner, [{ ...items[0], title: "With VAT", valueFils: 10_500_000 }], true);
  assert.equal((await db.select().from(leads).where(eq(leads.title, "With VAT")))[0].wonValueAed, 100_000);
});
it("starts the follow-ups of enquiries, and knows who they belong to", async () => {
  const base = { company: null, email: null, type: "villa", place: null, areaSqft: null, budgetAed: 90_000, channel: "phone", note: null, on: "2026-01-05" } as const;
  const items: Enquiry[] = [{ ...base, name: "Omar", phone: "0501234567", title: "Majlis", stage: "qualified", owner: "Mona" }, { ...base, name: "Gone", phone: null, title: "Old one", stage: "lost", owner: null }];
  await assert.rejects(bringEnquiries(U.salesperson, items), /./);
  assert.deepEqual(await bringEnquiries(U.owner, items), { added: 2, known: 0, skipped: [] });
  assert.equal((await bringEnquiries(U.owner, [{ ...items[0], name: "Mr Omar" }])).known, 1, "the same phone and project");
  const [l] = await db.select().from(leads).where(eq(leads.title, "Majlis"));
  assert.deepEqual([l.ownerId, today(l.createdAt)], [U.salesperson.userId, "2026-01-05"]);
  assert.ok((await db.select().from(tasks).where(eq(tasks.leadId, l.id))).some((t) => /Book the site visit/.test(t.title)));
  assert.equal(today((await db.select().from(leads).where(eq(leads.title, "Old one")))[0].closedAt!), "2026-01-05");
});
it("brings suppliers in, and leaves the ones that are there", async () => {
  const v = { trades: [], contactName: null, phone: null, email: null, address: null, trn: null, paymentTerms: null, leadTimeDays: null };
  await assert.rejects(bringSuppliers(U.salesperson, [{ ...v, name: "Oak LLC" }]), /./);
  await bringSuppliers(U.buyer, [{ ...v, name: "Oak LLC" }]);
  assert.deepEqual(await bringSuppliers(U.buyer, [{ ...v, name: "OAK llc" }, { ...v, name: "Tiles" }]), { added: 1, known: 1, skipped: [] });
  assert.equal((await db.select().from(suppliers).where(eq(suppliers.studioId, S.id))).length, 2);
});

const headsOf = (s: Sheet) => s.rows[3];
it("makes one file with every sheet a person may see", async () => {
  const all = await open((await reportFile(C.owner, null))!.file), names = all.map((s) => s.name);
  assert.deepEqual(names.slice(0, 4), ["Decide", "Contents", "Enquiries", "Quotations"]);
  assert.equal(names.length, reportsFor("owner").length + 2);
  const jobs = all.find((s) => s.name === "Jobs")!, row = jobs.rows.find((r) => r[1] === "Head office")!, at = (h: string) => Number(row[headsOf(jobs).indexOf(h)]);
  assert.deepEqual([at("Contract value (AED)"), at("Not invoiced yet (AED)"), at("Received with VAT (AED)"), at("To collect (AED)"), at("% done")], [100_000, 50_000, 52_500, 0, 0.49]);
  assert.match(jobs.rows[1][0], /<Fit & Out>/);
  // What went out can come back in, and nothing is added twice.
  const back = readBring(jobs.rows, "jobs")!;
  assert.equal((await bringJobs(U.owner, back.items as Job[], false)).added, 0);
  assert.equal(kindOfSheet(all.find((s) => s.name === "Purchase orders")!.rows), null);
});
it("keeps money and other people's leads from those who may not see them", async () => {
  const see = async (r: Role) => { const x = await open((await reportFile(C[r], null))!.file); return { names: x.map((s) => s.name), heads: x.flatMap(headsOf).join("|"), text: JSON.stringify(x) }; };
  const site = await see("surveyor"), sales = await see("salesperson"), buyer = await see("buyer");
  for (const name of ["Purchase orders", "Supplier bills", "Client payments", "VAT", "Variations", "Enquiries"]) assert.ok(!site.names.includes(name), name);
  for (const x of [site, sales]) assert.doesNotMatch(x.heads, /Contract value|Budget rate|Cost \(|Received/);
  for (const name of ["Suppliers", "Purchase orders", "Supplier bills", "Variations", "Client payments", "VAT", "Material schedule"]) assert.ok(!sales.names.includes(name), name);
  assert.doesNotMatch(buyer.heads, /Contract value|Received with VAT/);
  assert.match(sales.text, /Majlis/);
  assert.doesNotMatch(sales.text, /Head office|Villa 12/);
  assert.equal(await reportFile(C.salesperson, "vat"), null);
  assert.equal(await reportFile(C.owner, "nope"), null);
  assert.ok(!(await decisionsOf(C.salesperson)).some((d) => /suppliers/.test(d.why)));
});
it("keeps odd text whole and never runs it", async () => {
  const [s] = await open(writeXlsx([{ name: "A & B", title: "T", cols: [{ h: "x" }, { h: "n", k: "money", sum: true }, { h: "d", k: "day" }], rows: [["=1+1 <b>\u0001 نور", -12345, "2026-12-05"]] }], "u"));
  assert.equal(s.name, "A & B");
  assert.deepEqual(s.rows[4], ["=1+1 <b> نور", "-123.45", "46361"]);
});
it("opens the reports when asked in words", () => {
  const who = { leads: [], people: [], me: "x", sells: true };
  for (const t of ["make all my reports", "excel", "generate reports", "download all the reports", "give me the excel sheets"]) assert.deepEqual(understand(t, D, who), { do: "show", what: "reports" }, t);
});
