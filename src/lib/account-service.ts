import "server-only";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { memberships, passwordLinks, shops, studios, users } from "@/db/schema";
import { DEMO_LIMIT, isDemo } from "./demo-account";
import { seal, unseal } from "./session";
import { matchCode, newSecret, otpLink } from "./totp";
import { fail, need, type Actor, type Tx } from "./procurement-service";
import { canAssignRole } from "./roles";
import { notify } from "./studio-service";
import { clearFailures, isThrottled, recordFailure } from "./throttle";

/**
 * Someone's own account: a new password, a way back in, and an end to every other sign-in.
 * There is no email behind it, so a lost password comes back in one of two ways: with the code
 * that the person kept, or with a link from a manager of the only studio they work in.
 */
export const MIN_PASSWORD = 8;
const HOURS = 24;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const WEAK = /^(?:(.)\1+|0?123456789?0?|12345678\d*|password\d*|passw0rd\d*|qwerty\w*|iloveyou\d*|fitwise\d*|welcome\d*|admin\d*)$/i;
export function checkPassword(next: string, email: string) {
  if (next.length < MIN_PASSWORD) fail(`Password must be at least ${MIN_PASSWORD} characters`);
  // More than that isn't looked at when signing in, so it would only seem safer.
  if (Buffer.byteLength(next) > 72) fail("Password can be at most 72 characters");
  if (WEAK.test(next) || next.toLowerCase() === email || next.toLowerCase() === email.split("@")[0]) fail("This password is too easy to guess. Choose another one.");
}

/** Tells people about a sign-in from a browser they never used, in case it wasn't them. */
export async function newBrowser(u: Pick<typeof users.$inferSelect, "id" | "email">) {
  if (isDemo(u.email)) return;
  const [m] = await db.select({ studioId: memberships.studioId }).from(memberships).where(eq(memberships.userId, u.id)).limit(1);
  if (m) await notify(db, m.studioId, [u.id], null, { title: "Someone signed in to your account from a new browser", detail: "If it wasn't you, change your password now. That ends every other sign-in.", href: "/account" });
}

/** The account, once the person has shown that they know its password. Wrong tries count like wrong sign-ins. */
async function prove(userId: string, password: string) {
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  if (!u) fail("Account not found");
  if (isDemo(u.email)) fail(DEMO_LIMIT);
  if (await isThrottled(u.email)) fail("Too many failed attempts. Wait 15 minutes and try again.");
  if (!(await bcrypt.compare(password, u.passwordHash))) { await recordFailure(u.email); fail("Your current password is not right"); }
  return u;
}
/** Every other sign-in ends, and links and codes made before stop working. */
async function put(tx: Tx, userId: string, passwordHash: string) {
  await tx.update(users).set({ passwordHash, recoveryHash: null, sessionNo: sql`${users.sessionNo} + 1` }).where(eq(users.id, userId));
  await tx.delete(passwordLinks).where(and(eq(passwordLinks.userId, userId), isNull(passwordLinks.usedAt)));
}
export async function changePassword(userId: string, current: string, next: string) {
  const u = await prove(userId, current);
  checkPassword(next, u.email);
  const hash = await bcrypt.hash(next, 12);
  await db.transaction((tx) => put(tx, userId, hash));
}
export async function endOthers(userId: string) {
  const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
  if (!u) fail("Account not found");
  if (isDemo(u.email)) fail(DEMO_LIMIT);
  await db.update(users).set({ sessionNo: sql`${users.sessionNo} + 1` }).where(eq(users.id, userId));
}
export async function saveName(userId: string, name: string, phone: string | null) {
  const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
  if (!u) fail("Account not found");
  if (isDemo(u.email)) fail(DEMO_LIMIT);
  await db.update(users).set({ name, phone }).where(eq(users.id, userId));
}

// The code ---------------------------------------------------------------------------------------------------

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const bare = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");
/** Shown once. Only its fingerprint is kept. */
export async function makeCode(userId: string, password: string) {
  await prove(userId, password);
  return putCode(db, userId);
}
async function putCode(tx: Tx | typeof db, userId: string) {
  const code = Array.from(randomBytes(20), (b) => LETTERS[b % 32]).join("");
  await tx.update(users).set({ recoveryHash: sha(code) }).where(eq(users.id, userId));
  return code.match(/.{4}/g)!.join("-");
}
/** Back in with the code, also without the phone, so two-step sign-in is off afterwards. The answer is the same whether the email or the code was wrong. */
export async function recover(email: string, code: string, next: string) {
  const wrong = "The email or the code is not right";
  if (await isThrottled(email)) fail("Too many failed attempts. Wait 15 minutes and try again.");
  const [u] = await db.select().from(users).where(eq(users.email, email));
  if (!u?.recoveryHash || isDemo(email) || sha(bare(code)) !== u.recoveryHash) { await recordFailure(email); fail(wrong); }
  checkPassword(next, email);
  const hash = await bcrypt.hash(next, 12);
  await db.transaction(async (tx) => {
    // Works once, also when it is sent twice at the same moment.
    const [mine] = await tx.update(users).set({ recoveryHash: null, ...NO_TWO_STEP }).where(and(eq(users.id, u.id), eq(users.recoveryHash, u.recoveryHash!))).returning({ id: users.id });
    if (!mine) fail(wrong);
    await put(tx, u.id, hash);
  });
  await clearFailures(email);
  return u.id;
}

// The link ---------------------------------------------------------------------------------------------------

/** Why a manager of this studio may not open this account. It could hold more than this studio. */
async function barred(tx: Tx | typeof db, u: typeof users.$inferSelect, studioId: string) {
  if (isDemo(u.email)) return DEMO_LIMIT;
  const [mine, [shop]] = await Promise.all([tx.select({ studioId: memberships.studioId }).from(memberships).where(eq(memberships.userId, u.id)), tx.select({ id: shops.id }).from(shops).where(eq(shops.ownerId, u.id)).limit(1)]);
  if (!mine.some((m) => m.studioId === studioId)) return "This person isn't in your team any more";
  return mine.length > 1 || shop || u.isPlatformAdmin ? "This person also uses Fitwise outside your studio, so only they can change their password, with their recovery code." : null;
}
/** Someone in the team whose account this manager may help with. */
async function theirs(tx: Tx, actor: Actor, membershipId: string) {
  const [m] = await tx.select({ role: memberships.role, u: users }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(and(eq(memberships.id, membershipId), eq(memberships.studioId, actor.studioId)));
  if (!m) fail("This person isn't in your team any more");
  if (m.u.id === actor.userId) fail("Change your own account in My account");
  if (!canAssignRole(actor.role, m.role)) fail("Your role can't do that");
  const no = await barred(tx, m.u, actor.studioId);
  if (no) fail(no);
  return m.u;
}
/** Nobody gets into an account quietly: the person and the owners read about it. */
async function tell(tx: Tx, actor: Actor, userId: string, [them, bosses]: [string, string]) {
  const owners = await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, actor.studioId), inArray(memberships.role, ["owner"])));
  await notify(tx, actor.studioId, [userId], actor.userId, { title: them, detail: "If you didn't ask for it, tell the owner.", href: "/account" });
  await notify(tx, actor.studioId, owners.map((o) => o.id).filter((id) => id !== userId), actor.userId, { title: bosses, href: "/team" });
}
export async function makeLink(actor: Actor, membershipId: string) {
  need(actor, "manage_team");
  return db.transaction(async (tx) => {
    const u = await theirs(tx, actor, membershipId);
    const token = randomBytes(24).toString("base64url");
    await tx.delete(passwordLinks).where(eq(passwordLinks.userId, u.id));
    await tx.insert(passwordLinks).values({ studioId: actor.studioId, userId: u.id, byId: actor.userId, tokenHash: sha(token), expiresAt: new Date(Date.now() + HOURS * 3_600_000) });
    await tell(tx, actor, u.id, [`${actor.name} made a link for a new password for you`, `${actor.name} made a new password link for ${u.name}`]);
    return token;
  });
}
const open = (token: string) => and(eq(passwordLinks.tokenHash, sha(token)), isNull(passwordLinks.usedAt), gt(passwordLinks.expiresAt, new Date()));
export async function linkOf(token: string) {
  const [l] = await db.select({ studioId: passwordLinks.studioId, studio: studios.name, u: users }).from(passwordLinks).innerJoin(users, eq(users.id, passwordLinks.userId)).innerJoin(studios, eq(studios.id, passwordLinks.studioId)).where(open(token));
  return l && !(await barred(db, l.u, l.studioId)) ? { name: l.u.name, email: l.u.email, studio: l.studio } : null;
}
export async function followLink(token: string, next: string) {
  const over = "This link has expired or was already used. Ask your manager for a new one.";
  const known = await linkOf(token);
  if (!known) fail(over);
  checkPassword(next, known.email);
  const hash = await bcrypt.hash(next, 12);
  const who = await db.transaction(async (tx) => {
    const [l] = await tx.update(passwordLinks).set({ usedAt: new Date() }).where(open(token)).returning();
    if (!l) fail(over);
    const [u] = await tx.select().from(users).where(eq(users.id, l.userId)).for("update");
    if (await barred(tx, u, l.studioId)) fail(over);
    await put(tx, u.id, hash);
    await notify(tx, l.studioId, [l.byId], null, { title: `${u.name} has a new password`, href: "/team" });
    return { id: u.id, twoStep: !!u.twoStepAt };
  });
  await clearFailures(known.email);
  return who;
}

// Two steps --------------------------------------------------------------------------------------------------

const NO_TWO_STEP = { twoStepSecret: null, twoStepAt: null } as const;
/** Checks a code and uses it up. False for a wrong one, and for one that was used before, also at the same moment. */
export async function spendCode(u: Pick<typeof users.$inferSelect, "id" | "twoStepSecret" | "twoStepUsed">, code: string) {
  const secret = u.twoStepSecret && (await unseal(u.twoStepSecret));
  const step = secret ? matchCode(secret, code, u.twoStepUsed) : null;
  if (step === null) return false;
  const [mine] = await db.update(users).set({ twoStepUsed: step }).where(and(eq(users.id, u.id), eq(users.twoStepSecret, u.twoStepSecret!), lt(users.twoStepUsed, step))).returning({ id: users.id });
  return !!mine;
}
/** A secret for the app to scan. Nothing changes at sign-in until a code from it has come back. */
export async function startTwoStep(userId: string, password: string) {
  const u = await prove(userId, password);
  if (u.twoStepAt) fail("Two-step sign-in is on already");
  const secret = newSecret();
  await db.update(users).set({ twoStepSecret: await seal(secret) }).where(and(eq(users.id, userId), isNull(users.twoStepAt)));
  return { secret, link: otpLink(secret, u.email) };
}
/** On from now. Every other sign-in ends, and a new recovery code is the way in without the phone. */
export async function confirmTwoStep(userId: string, code: string) {
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  if (!u?.twoStepSecret || isDemo(u.email)) fail("Start again");
  if (u.twoStepAt) fail("Two-step sign-in is on already");
  if (await isThrottled(u.email)) fail("Too many failed attempts. Wait 15 minutes and try again.");
  if (!(await spendCode(u, code))) { await recordFailure(u.email); fail(BAD_CODE); }
  return db.transaction(async (tx) => {
    const [on] = await tx.update(users).set({ twoStepAt: new Date(), sessionNo: sql`${users.sessionNo} + 1` }).where(and(eq(users.id, userId), eq(users.twoStepSecret, u.twoStepSecret!), isNull(users.twoStepAt))).returning({ id: users.id });
    if (!on) fail("Start again");
    return putCode(tx, userId);
  });
}
export const BAD_CODE = "That code isn't right. Wait for the next one in your app and try again.";
export async function endTwoStep(userId: string, password: string, code: string) {
  const u = await prove(userId, password);
  if (!u.twoStepAt) fail("Two-step sign-in is off already");
  if (!(await spendCode(u, code))) { await recordFailure(u.email); fail(BAD_CODE); }
  await db.update(users).set(NO_TWO_STEP).where(eq(users.id, userId));
}
/** For someone who lost their phone and their code. The same people as for a new password, and nobody does it quietly. */
export async function dropTwoStep(actor: Actor, membershipId: string) {
  need(actor, "manage_team");
  await db.transaction(async (tx) => {
    const m = await theirs(tx, actor, membershipId);
    if (!m.twoStepAt) fail("Two-step sign-in is off already");
    await tx.update(users).set(NO_TWO_STEP).where(eq(users.id, m.id));
    await tell(tx, actor, m.id, [`${actor.name} switched off your two-step sign-in`, `${actor.name} switched off two-step sign-in for ${m.name}`]);
  });
}
