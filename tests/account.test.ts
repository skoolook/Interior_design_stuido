/** A person's own account: a new password, the way back in, and who may never open it. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import bcrypt from "bcryptjs";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { memberships, notifications, passwordLinks, studios, users } from "@/db/schema";
import * as svc from "@/lib/account-service";
import type { Actor } from "@/lib/procurement-service";
import { clearFailures } from "@/lib/throttle";

const tag = `ac-${Date.now()}`, OLD = "old-Password-1", mail = (n: string) => `${tag}-${n}@example.test`;
const ids: Record<string, { user: string; member: string }> = {}, made: string[] = [];
let actor: (n: string, role: Actor["role"]) => Actor;
const me = async (n: string) => (await db.select().from(users).where(eq(users.id, ids[n].user)))[0];
const opens = async (n: string, p: string) => bcrypt.compare(p, (await me(n)).passwordHash);
before(async () => {
  const [a, b] = await db.insert(studios).values([{ name: tag }, { name: `${tag}b` }]).returning();
  made.push(a.id, b.id);
  const passwordHash = await bcrypt.hash(OLD, 4);
  for (const [n, role] of [["owner", "owner"], ["lead", "sales_manager"], ["sam", "salesperson"], ["pat", "designer"], ["rio", "buyer"], ["both", "designer"]] as const) {
    const [u] = await db.insert(users).values({ name: n, email: mail(n), passwordHash }).returning();
    const [m] = await db.insert(memberships).values({ userId: u.id, studioId: a.id, role }).returning();
    ids[n] = { user: u.id, member: m.id };
  }
  await db.insert(memberships).values({ userId: ids.both.user, studioId: b.id, role: "owner" });
  actor = (n, role) => ({ studioId: a.id, userId: ids[n].user, name: n, role });
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, made));
  await db.delete(users).where(inArray(users.id, Object.values(ids).map((x) => x.user)));
  await db.$client.end();
});

it("changes a password only for someone who knows it, and ends every other sign-in", async () => {
  await assert.rejects(svc.changePassword(ids.sam.user, "wrong", "Something-new-1"), /not right/);
  for (const bad of ["short", "12345678", "password1", "aaaaaaaaaa", mail("sam"), "é".repeat(40)]) await assert.rejects(svc.changePassword(ids.sam.user, OLD, bad), /at least|too easy|at most/, bad);
  const before = (await me("sam")).sessionNo;
  await svc.changePassword(ids.sam.user, OLD, "Something-new-1");
  assert.ok(await opens("sam", "Something-new-1"));
  assert.equal((await me("sam")).sessionNo, before + 1);
  await svc.endOthers(ids.sam.user);
  assert.equal((await me("sam")).sessionNo, before + 2);
});
it("lets a person back in with their code, once", async () => {
  await assert.rejects(svc.makeCode(ids.owner.user, "wrong"), /not right/);
  const code = await svc.makeCode(ids.owner.user, OLD);
  assert.match(code, /^([A-Z2-9]{4}-){4}[A-Z2-9]{4}$/);
  assert.ok(!(await me("owner")).recoveryHash!.includes(code), "only a fingerprint is kept");
  // The same words for a wrong code, an unknown email and an account without a code.
  for (const [m, c] of [[mail("owner"), "AAAA-AAAA"], [mail("nobody"), code], [mail("pat"), code], [mail("pat"), ""]]) await assert.rejects(svc.recover(m, c, "Fresh-start-22"), /^Error: The email or the code is not right$/);
  await assert.rejects(svc.recover(mail("owner"), code, "short"), /at least/);
  const tries = await Promise.allSettled([1, 2].map(() => svc.recover(mail("owner"), code.toLowerCase().replaceAll("-", " "), "Fresh-start-22")));
  assert.equal(tries.filter((t) => t.status === "fulfilled").length, 1);
  assert.ok(await opens("owner", "Fresh-start-22"));
  await assert.rejects(svc.recover(mail("owner"), code, "Fresh-start-23"), /not right/);
});
it("stops guessing", async () => {
  for (let i = 0; i < 10; i++) await svc.recover(mail("guess"), `X${i}`, "Fresh-start-22").catch(() => {});
  await assert.rejects(svc.recover(mail("guess"), "X", "Fresh-start-22"), /Too many/);
  await clearFailures(mail("guess"));
});
it("gives a manager a link that works once, and tells the person and the owner", async () => {
  await assert.rejects(svc.makeLink(actor("sam", "salesperson"), ids.pat.member));
  await assert.rejects(svc.makeLink(actor("lead", "sales_manager"), ids.owner.member), /can't/);
  await assert.rejects(svc.makeLink(actor("lead", "sales_manager"), ids.lead.member), /My account/);
  await assert.rejects(svc.makeLink({ ...actor("lead", "sales_manager"), studioId: made[1] }, ids.pat.member), /isn't in your team/);
  // This account opens another studio too, so nobody here may take it over.
  await assert.rejects(svc.makeLink(actor("owner", "owner"), ids.both.member), /outside your studio/);
  const first = await svc.makeLink(actor("lead", "sales_manager"), ids.pat.member), link = await svc.makeLink(actor("lead", "sales_manager"), ids.pat.member);
  assert.equal(await svc.linkOf(first), null, "a newer link ends the older one");
  assert.equal((await svc.linkOf(link))!.email, mail("pat"));
  const told = await db.select().from(notifications).where(eq(notifications.studioId, made[0]));
  assert.deepEqual(new Set(told.map((n) => n.userId)), new Set([ids.pat.user, ids.owner.user]));
  assert.ok(told.every((n) => !`${n.title}${n.detail}${n.href}`.includes(link)), "the link itself is told to nobody");
  await assert.rejects(svc.followLink(link, "12345678"), /too easy/);
  assert.equal(await svc.followLink(link, "Brand-new-pass"), ids.pat.user);
  assert.ok(await opens("pat", "Brand-new-pass"));
  await assert.rejects(svc.followLink(link, "Brand-new-pass2"), /expired or was already used/);
});
it("ends a link that is a day old, and one for someone who joined another studio meanwhile", async () => {
  const old = await svc.makeLink(actor("owner", "owner"), ids.rio.member);
  await db.update(passwordLinks).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(passwordLinks.userId, ids.rio.user));
  assert.equal(await svc.linkOf(old), null);
  await assert.rejects(svc.followLink(old, "Brand-new-pass"), /expired/);
  const link = await svc.makeLink(actor("owner", "owner"), ids.rio.member);
  await db.insert(memberships).values({ userId: ids.rio.user, studioId: made[1], role: "buyer" });
  await assert.rejects(svc.followLink(link, "Brand-new-pass"), /expired/);
  assert.ok(await opens("rio", OLD));
});
