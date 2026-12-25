import "server-only";
import { cookies } from "next/headers";
import { sealData, unsealData } from "iron-session";

export type SessionData = { userId?: string; studioId?: string; /** The browser that rings for this person. Signing out silences it. */ device?: string };

const COOKIE_NAME = "fitwise_session";
const MAX_AGE = 60 * 60 * 24 * 14; // 14 days

function password() {
  const p = process.env.SESSION_PASSWORD;
  if (!p || p.length < 32) throw new Error("SESSION_PASSWORD must be at least 32 characters");
  return p;
}

export async function getSession(): Promise<SessionData> {
  const cookie = (await cookies()).get(COOKIE_NAME)?.value;
  if (!cookie) return {};
  try {
    return await unsealData<SessionData>(cookie, { password: password(), ttl: MAX_AGE });
  } catch {
    return {};
  }
}

export async function setSession(next: SessionData) {
  // The device stays known when someone else signs in on it, so signing out still silences it.
  const data = "device" in next ? next : { ...next, device: (await getSession()).device };
  const sealed = await sealData(data, { password: password(), ttl: MAX_AGE });
  (await cookies()).set(COOKIE_NAME, sealed, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function clearSession() {
  (await cookies()).delete(COOKIE_NAME);
}
