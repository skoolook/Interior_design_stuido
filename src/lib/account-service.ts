import "server-only";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { memberships, passwordLinks, shops, studios, users } from "@/db/schema";
import { DEMO_LIMIT, isDemo } from "./demo-account";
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
  const code = Array.from(randomBytes(20), (b) => LETTERS[b % 32]).join("");
  await db.update(users).set({ recoveryHash: sha(code) }).where(eq(users.id, userId));
  return code.match(/.{4}/g)!.join("-");
}
/** Back in with the code. The answer is the same whether the email or the code was wrong. */
export async function recover(email: string, code: string, next: string) {
  const wrong = "The email or the code is not right";
  if (await isThrottled(email)) fail("Too many failed attempts. Wait 15 minutes and try again.");
  const [u] = await db.select().from(users).where(eq(users.email, email));
  if (!u?.recoveryHash || isDemo(email) || sha(bare(code)) !== u.recoveryHash) { await recordFailure(email); fail(wrong); }
  checkPassword(next, email);
  const hash = await bcrypt.hash(next, 12);
  await db.transaction(async (tx) => {
    // Works once, also when it is sent twice at the same moment.
    const [mine] = await tx.update(users).set({ recoveryHash: null }).where(and(eq(users.id, u.id), eq(users.recoveryHash, u.recoveryHash!))).returning({ id: users.id });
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
export async function makeLink(actor: Actor, membershipId: string) {
  need(actor, "manage_team");
  return db.transaction(async (tx) => {
    const [m] = await tx.select({ role: memberships.role, u: users }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(and(eq(memberships.id, membershipId), eq(memberships.studioId, actor.studioId)));
    if (!m) fail("This person isn't in your team any more");
    if (m.u.id === actor.userId) fail("Change your own password in My account");
    if (!canAssignRole(actor.role, m.role)) fail("Your role can't do that");
    const no = await barred(tx, m.u, actor.studioId);
    if (no) fail(no);
    const token = randomBytes(24).toString("base64url");
    await tx.delete(passwordLinks).where(eq(passwordLinks.userId, m.u.id));
    await tx.insert(passwordLinks).values({ studioId: actor.studioId, userId: m.u.id, byId: actor.userId, tokenHash: sha(token), expiresAt: new Date(Date.now() + HOURS * 3_600_000) });
    // Nobody gets into an account quietly: the person and the owners read about it.
    const owners = await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, actor.studioId), inArray(memberships.role, ["owner"])));
    await notify(tx, actor.studioId, [m.u.id], actor.userId, { title: `${actor.name} made a link for a new password for you`, detail: "If you didn't ask for it, tell the owner.", href: "/account" });
    await notify(tx, actor.studioId, owners.map((o) => o.id).filter((id) => id !== m.u.id), actor.userId, { title: `${actor.name} made a new password link for ${m.u.name}`, href: "/team" });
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
  const id = await db.transaction(async (tx) => {
    const [l] = await tx.update(passwordLinks).set({ usedAt: new Date() }).where(open(token)).returning();
    if (!l) fail(over);
    const [u] = await tx.select().from(users).where(eq(users.id, l.userId)).for("update");
    if (await barred(tx, u, l.studioId)) fail(over);
    await put(tx, u.id, hash);
    await notify(tx, l.studioId, [l.byId], null, { title: `${u.name} has a new password`, href: "/team" });
    return u.id;
  });
  await clearFailures(known.email);
  return id;
}
