import "server-only";
import { createHash } from "node:crypto";
import { and, count, eq, gt, lt } from "drizzle-orm";
import { db } from "@/db";
import { loginAttempts } from "@/db/schema";

const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 10;

/**
 * Limits failed sign-ins per email address, counted in the database so it holds
 * across restarts and servers. It isn't keyed on IP: behind a proxy that header
 * can be forged, and a whole studio often shares one address.
 */
const keyOf = (email: string) => createHash("sha256").update(email).digest("hex");
const windowStart = () => new Date(Date.now() - WINDOW_MS);

export async function isThrottled(email: string) {
  const [row] = await db
    .select({ n: count() })
    .from(loginAttempts)
    .where(and(eq(loginAttempts.keyHash, keyOf(email)), gt(loginAttempts.createdAt, windowStart())));
  return row.n >= MAX_FAILURES;
}

export async function recordFailure(email: string) {
  await db.delete(loginAttempts).where(lt(loginAttempts.createdAt, windowStart()));
  await db.insert(loginAttempts).values({ keyHash: keyOf(email) });
}

export async function clearFailures(email: string) {
  await db.delete(loginAttempts).where(eq(loginAttempts.keyHash, keyOf(email)));
}
