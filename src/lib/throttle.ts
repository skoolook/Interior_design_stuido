import "server-only";
import { createHash } from "node:crypto";
import { and, count, eq, gt, lt } from "drizzle-orm";
import { inArray } from "@/db/among";
import { cookies, headers } from "next/headers";
import { db } from "@/db";
import { loginAttempts } from "@/db/schema";
import { seal, unseal } from "./session";

const WINDOW_MS = 15 * 60_000;
export const MAX_FAILURES = 10;

/**
 * Counts tries in the database, so that it holds across restarts and servers. Only a fingerprint is kept.
 *
 * Wrong passwords count per email address. A browser that this person has signed in with before has a count
 * of its own, so a stranger who keeps guessing can't lock them out.
 */
const keyOf = (what: string) => createHash("sha256").update(what).digest("hex");
const windowStart = () => new Date(Date.now() - WINDOW_MS);

export async function isThrottled(what: string, most = MAX_FAILURES) {
  const [row] = await db.select({ n: count() }).from(loginAttempts).where(and(eq(loginAttempts.keyHash, keyOf(what)), gt(loginAttempts.createdAt, windowStart())));
  return row.n >= most;
}
export async function recordFailure(...what: (string | null)[]) {
  const keys = what.filter((w): w is string => !!w);
  await db.delete(loginAttempts).where(lt(loginAttempts.createdAt, windowStart()));
  if (keys.length) await db.insert(loginAttempts).values(keys.map((k) => ({ keyHash: keyOf(k) })));
}
export async function clearFailures(...what: string[]) {
  await db.delete(loginAttempts).where(inArray(loginAttempts.keyHash, what.map(keyOf)));
}

/**
 * Where a request comes from, as the hosting's own front door writes it down. A whole office shares one address,
 * so what is counted by it has room for many people. Without it, on a developer's computer, nothing is counted.
 */
export async function placeOf(kind: string) {
  const ip = (await headers()).get("x-real-ip")?.trim();
  return ip ? `${kind}@${ip}` : null;
}
/** Counts one more, and says whether that is too many for one place in a quarter of an hour. */
export async function tooMany(kind: string, most: number) {
  const place = await placeOf(kind);
  if (!place) return false;
  if (await isThrottled(place, most)) return true;
  await recordFailure(place);
  return false;
}
export const SLOW_DOWN = "Too many tries from here. Wait 15 minutes and try again.";

// Browsers that somebody signed in with before -----------------------------------------------------------------

const KNOWN = "fitwise_known";
const YEAR = 60 * 60 * 24 * 365;
async function knownIds(): Promise<string[]> {
  const v = (await cookies()).get(KNOWN)?.value, text = v ? await unseal(v) : null;
  try { const ids: unknown = JSON.parse(text ?? "[]"); return Array.isArray(ids) ? ids.filter((x) => typeof x === "string") : []; } catch { return []; }
}
/** By the email's fingerprint, so the answer is the same whether there is an account or not. */
export const isKnown = async (email: string) => (await knownIds()).includes(keyOf(`known:${email}`));
export async function rememberBrowser(email: string) {
  const id = keyOf(`known:${email}`), ids = [id, ...(await knownIds()).filter((x) => x !== id)].slice(0, 10);
  (await cookies()).set(KNOWN, await seal(JSON.stringify(ids)), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: YEAR });
}
