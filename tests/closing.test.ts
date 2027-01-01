/** The final account: when it can go out, what a yes covers, and who is asked. Against a real database. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, asc, eq, inArray, isNull, like } from "drizzle-orm";
import { db } from "@/db";
import { clientPayments, clients, finalAccounts, leads, memberships, siteChanges, studios, tasks, users, type Role } from "@/db/schema";
import { sweep } from "@/lib/automation-service";
import { answerAccount, accountOf, sendAccount } from "@/lib/closing-service";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";

const D = today();
const tag = `close-${Date.now()}`;
const A = {} as Record<Role, Actor>;
let stranger: Actor;
let job: typeof leads.$inferSelect;
const person = async (role: Role, studioId: string, name: string = role): Promise<Actor> => {
  const [u] = await db.insert(users).values({ email: `${tag}-${name}@example.test`, name, passwordHash: "x" }).returning();
  await db.insert(memberships).values({ userId: u.id, studioId, role });
  return { studioId, userId: u.id, name, role };
};
const open = (key: string) => db.select().from(tasks).where(and(eq(tasks.leadId, job.id), isNull(tasks.doneAt), like(tasks.autoKey, `${key}%`)));
const say = async (accept: boolean, note: string | null = null) => answerAccount(job.jobToken, { accept, note, name: "Noor", sentAt: (await accountOf(job.id))!.sentAt.getTime() });

before(async () => {
  const [s, t] = await db.insert(studios).values([{ name: `${tag} A` }, { name: `${tag} B` }]).returning();
  for (const role of ["owner", "salesperson", "accountant", "project_manager"] as Role[]) A[role] = await person(role, s.id);
  stranger = await person("owner", t.id, "stranger");
  const [c] = await db.insert(clients).values({ studioId: s.id, name: "Noor" }).returning();
  [job] = await db.insert(leads).values({ studioId: s.id, clientId: c.id, title: "Villa", projectType: "villa", stage: "won", ownerId: A.salesperson.userId, wonValueAed: 100_000, closedAt: new Date() }).returning();
  await db.insert(clientPayments).values([60_000_00, 40_000_00].map((netFils, n) => ({ studioId: s.id, leadId: job.id, position: n, name: `Stage ${n}`, netFils, vatFils: netFils / 20, dueOn: addDays(D, n * 9), paidOn: n ? null : D, token: `${tag}-${n}` })));
});
after(async () => {
  await db.delete(studios).where(like(studios.name, `${tag}%`));
  await db.delete(users).where(inArray(users.id, [...Object.values(A), stranger].map((a) => a.userId)));
  await db.$client.end();
});

it("asks the accountant a few days after the handover, not before", async () => {
  await assert.rejects(sendAccount(A.accountant, job.id), /confirm the handover/);
  await db.update(leads).set({ handedOverAt: new Date(Date.now() - 86_400_000) }).where(eq(leads.id, job.id));
  await sweep(job.studioId);
  assert.equal((await open("account:")).length, 0);
  await db.update(leads).set({ handedOverAt: new Date(Date.now() - 4 * 86_400_000) }).where(eq(leads.id, job.id));
  await sweep(job.studioId);
  await sweep(job.studioId);
  assert.deepEqual((await open("account:send")).map((t) => t.assigneeId), [A.accountant.userId]);
});

it("goes out only with figures that are settled", async () => {
  await assert.rejects(sendAccount(A.project_manager, job.id), /role/);
  await assert.rejects(sendAccount(stranger, job.id), /not found/i);
  const [change] = await db.insert(siteChanges).values({ studioId: job.studioId, leadId: job.id, no: 1, title: "Sockets", netFils: 1_000_00, vatFils: 50_00, costFils: 0, extraDays: 0, status: "sent", sentAt: new Date() }).returning();
  await assert.rejects(sendAccount(A.accountant, job.id), /Sockets/);
  await db.delete(siteChanges).where(eq(siteChanges.id, change.id));
  await db.update(leads).set({ wonValueAed: 90_000 }).where(eq(leads.id, job.id));
  await assert.rejects(sendAccount(A.accountant, job.id), /add up/);
  await db.update(leads).set({ wonValueAed: 100_000 }).where(eq(leads.id, job.id));
  await sendAccount(A.accountant, job.id);
  assert.equal((await accountOf(job.id))!.totalFils, 105_000_00);
  assert.equal((await open("account:")).length, 0);
});

it("takes an objection, and a yes only to the figures on the client's screen", async () => {
  await db.update(finalAccounts).set({ sentAt: new Date(Date.now() - 8 * 86_400_000) }).where(eq(finalAccounts.leadId, job.id));
  await sweep(job.studioId);
  assert.deepEqual((await open("account:ask")).map((t) => t.assigneeId), [A.salesperson.userId]);
  await assert.rejects(say(false), /what isn't right/);
  await say(false, "The mirror was never fitted");
  assert.deepEqual((await open("account:")).map((t) => [t.autoKey!.split(":")[1], t.assigneeId]), [["no", A.accountant.userId]]);
  const old = (await accountOf(job.id))!.sentAt.getTime();
  await sendAccount(A.accountant, job.id);
  await assert.rejects(answerAccount(job.jobToken, { accept: true, name: "Noor", note: null, sentAt: old }), /reload/);
  const [last] = await db.select().from(clientPayments).where(and(eq(clientPayments.leadId, job.id), isNull(clientPayments.paidOn))).orderBy(asc(clientPayments.position));
  await db.update(clientPayments).set({ netFils: 45_000_00 }).where(eq(clientPayments.id, last.id));
  await assert.rejects(say(true), /changing these figures/);
  await db.update(clientPayments).set({ netFils: 40_000_00 }).where(eq(clientPayments.id, last.id));
  const both = await Promise.allSettled([say(true), say(true)]);
  assert.equal(both.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal((await accountOf(job.id))!.status, "agreed");
  await assert.rejects(sendAccount(A.accountant, job.id), /agreed to these figures/);
  await sweep(job.studioId);
  assert.equal((await open("account:")).length, 0);
});
