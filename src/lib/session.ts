import "server-only";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { sealData, unsealData } from "iron-session";
import { db } from "@/db";
import { users } from "@/db/schema";

export type SessionData = { userId?: string; studioId?: string; /** The browser that rings for this person. Signing out silences it. */ device?: string; /** Has to match the number on the account. */ no?: number };

const COOKIE_NAME = "fitwise_session";
const MAX_AGE = 60 * 60 * 24 * 14; // 14 days

function password() {
  const p = process.env.SESSION_PASSWORD;
  if (!p || p.length < 32) throw new Error("SESSION_PASSWORD must be at least 32 characters");
  return p;
}

const numberOf = async (userId: string) => (await db.select({ no: users.sessionNo }).from(users).where(eq(users.id, userId)))[0]?.no;

export async function getSession(): Promise<SessionData> {
  const cookie = (await cookies()).get(COOKIE_NAME)?.value;
  if (!cookie) return {};
  const s = await unsealData<SessionData>(cookie, { password: password(), ttl: MAX_AGE }).catch((): SessionData => ({}));
  // Signed out from somewhere else, or the password has changed since. When the database doesn't answer, that is an
  // error and not a sign-out: otherwise a hiccup of a second would send everybody to the sign-in page.
  return s.userId && (s.no ?? 0) !== (await numberOf(s.userId)) ? { device: s.device } : s;
}

export async function setSession(next: SessionData) {
  // The device stays known when someone else signs in on it, so signing out still silences it.
  const data = { ...("device" in next ? next : { ...next, device: (await getSession()).device }), no: next.userId ? await numberOf(next.userId) : undefined };
  const sealed = await sealData(data, { password: password(), ttl: MAX_AGE });
  (await cookies()).set(COOKIE_NAME, sealed, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

/** For a secret that the database keeps but can't read by itself. */
export const seal = (text: string) => sealData({ text }, { password: password(), ttl: 0 });
export const unseal = async (sealed: string) => (await unsealData<{ text?: string }>(sealed, { password: password(), ttl: 0 }).catch(() => ({ text: undefined }))).text ?? null;

export async function clearSession() {
  (await cookies()).delete(COOKIE_NAME);
}
