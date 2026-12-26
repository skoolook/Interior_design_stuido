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
import { codeAt, matchCode, stepAt } from "@/lib/totp";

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
  assert.deepEqual(await svc.followLink(link, "Brand-new-pass"), { id: ids.pat.user, twoStep: false });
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

it("makes the same codes as every authenticator app", () => {
  const KEY = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // RFC 6238, appendix B
  for (const [t, code] of [[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [2000000000, "279037"], [20000000000, "353130"]] as const) assert.equal(codeAt(KEY, stepAt(t * 1000)), code);
  const now = 1234567890_000, s = stepAt(now);
  assert.equal(matchCode(KEY, "005 924", 0, now), s);
  assert.equal(matchCode(KEY, codeAt(KEY, s - 1), 0, now), s - 1, "a slow phone");
  assert.equal(matchCode(KEY, codeAt(KEY, s - 2), 0, now), null);
  assert.equal(matchCode(KEY, "005924", s, now), null, "used before");
  for (const bad of ["", "00592", "abcdef", "0059240"]) assert.equal(matchCode(KEY, bad, 0, now), null);
});

it("asks for the phone only once a code from it came back, and takes each code once", async () => {
  const PW = "Two-steps-please-1", id = ids.lead.user, at = (s: string, n = 0) => codeAt(s, stepAt(Date.now()) + n);
  await db.update(users).set({ passwordHash: await bcrypt.hash(PW, 4) }).where(eq(users.id, id));
  await clearFailures(mail("lead"));
  await assert.rejects(svc.startTwoStep(id, "wrong"), /not right/);
  const { secret, link } = await svc.startTwoStep(id, PW);
  assert.ok(link.includes(secret) && !(await me("lead")).twoStepSecret!.includes(secret), "sealed in the database");
  assert.equal((await me("lead")).twoStepAt, null);
  await assert.rejects(svc.confirmTwoStep(id, "000000"), /isn't right/);
  const no = (await me("lead")).sessionNo, code = await svc.confirmTwoStep(id, at(secret, -1));
  assert.ok((await me("lead")).twoStepAt);
  assert.equal((await me("lead")).sessionNo, no + 1, "other sign-ins end");
  await assert.rejects(svc.startTwoStep(id, PW), /on already/, "nobody swaps the phone");
  assert.equal(await svc.spendCode(await me("lead"), at(secret, -1)), false, "used to switch it on");
  const row = await me("lead"), now = at(secret);
  assert.deepEqual((await Promise.all([1, 2].map(() => svc.spendCode(row, now)))).sort(), [false, true], "once, also at the same moment");
  await assert.rejects(svc.endTwoStep(id, PW, now), /isn't right/);

  // A manager's link changes the password, and still leaves the phone to pass.
  const l = await svc.makeLink(actor("owner", "owner"), ids.lead.member);
  assert.deepEqual(await svc.followLink(l, "Another-pass-3"), { id, twoStep: true });
  assert.ok((await me("lead")).twoStepAt);
  await svc.changePassword(id, "Another-pass-3", PW);
  await assert.rejects(svc.recover(mail("lead"), code, "Back-again-44"), /not right/, "a new password ends the old code");
  const fresh = await svc.makeCode(id, PW);
  await svc.recover(mail("lead"), fresh, "Back-again-44");
  assert.equal((await me("lead")).twoStepAt, null, "the recovery code stands in for a lost phone");
});

it("lets a manager switch it off for their own people, never quietly", async () => {
  await db.update(users).set({ twoStepAt: new Date(), twoStepSecret: "x" }).where(inArray(users.id, [ids.lead.user, ids.owner.user, ids.both.user]));
  await assert.rejects(svc.dropTwoStep(actor("sam", "salesperson"), ids.lead.member));
  await assert.rejects(svc.dropTwoStep(actor("lead", "sales_manager"), ids.owner.member), /can't/);
  await assert.rejects(svc.dropTwoStep(actor("lead", "sales_manager"), ids.lead.member), /My account/);
  await assert.rejects(svc.dropTwoStep(actor("owner", "owner"), ids.both.member), /outside your studio/);
  await svc.dropTwoStep(actor("owner", "owner"), ids.lead.member);
  assert.equal((await me("lead")).twoStepAt, null);
  assert.ok((await db.select().from(notifications).where(eq(notifications.userId, ids.lead.user))).some((n) => /switched off your two-step/.test(n.title)));
  await assert.rejects(svc.dropTwoStep(actor("owner", "owner"), ids.lead.member), /off already/);
});
