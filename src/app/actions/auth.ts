"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { and, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { BAD_CODE, checkPassword, newBrowser, spendCode } from "@/lib/account-service";
import { isDemo } from "@/lib/demo-account";
import { db } from "@/db";
import { invitations, memberships, studios, users } from "@/db/schema";
import { getCurrentUser, isPlatformAdminEmail, switchStudio } from "@/lib/auth";
import { forgetDevice } from "@/lib/assistant-service";
import { clearSession, getSession, setSession } from "@/lib/session";
import { MAX_FAILURES, SLOW_DOWN, clearFailures, isKnown, isThrottled, placeOf, recordFailure, rememberBrowser, tooMany } from "@/lib/throttle";
import { ProcurementError } from "@/lib/procurement-service";

export type FormState = { error?: string; ok?: string } | undefined;

const email = z.string().trim().toLowerCase().email("Enter a valid email address");
const password = z.string().min(8, "Password must be at least 8 characters");

/** What is wrong with a new password, or nothing. */
function badPassword(next: string, mail: string) {
  try { checkPassword(next, mail); return null; } catch (e) { if (e instanceof ProcurementError) return e.message; throw e; }
}

const signupSchema = z.object({
  name: z.string().trim().min(2, "Enter your name"),
  email,
  password,
  accountType: z.enum(["studio", "freelance"]),
  studioName: z.string().trim().optional(),
});

export async function signup(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = signupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, accountType } = parsed.data;
  const studioName =
    accountType === "freelance"
      ? parsed.data.studioName || `${name} (Freelance)`
      : parsed.data.studioName;
  if (!studioName || studioName.length < 2) return { error: "Enter your studio's name" };

  if (isDemo(parsed.data.email)) return { error: "This address belongs to the demo. Use your own email address." };
  const bad = badPassword(parsed.data.password, parsed.data.email);
  if (bad) return { error: bad };
  if (await tooMany("signup", 20)) return { error: SLOW_DOWN };
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, parsed.data.email));
  if (existing) return { error: "An account with this email already exists. Sign in instead." };

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const { userId, studioId } = await db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({
        name,
        email: parsed.data.email,
        passwordHash,
        isPlatformAdmin: isPlatformAdminEmail(parsed.data.email),
      })
      .returning({ id: users.id });
    const [studio] = await tx
      .insert(studios)
      .values({ name: studioName, kind: accountType })
      .returning({ id: studios.id });
    await tx.insert(memberships).values({ userId: user.id, studioId: studio.id, role: "owner" });
    return { userId: user.id, studioId: studio.id };
  });

  await setSession({ userId, studioId });
  await rememberBrowser(parsed.data.email);
  redirect("/dashboard");
}

const DUMMY_HASH = bcrypt.hashSync("no such account", 12);

const loginSchema = z.object({ email, password: z.string().min(1, "Enter your password") });

type LoginState = (NonNullable<FormState> & { /** The password was right, now the code from the app. */ step?: "code" }) | undefined;
export async function login(_: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  // A browser they used before has its own count, so a stranger's guesses don't lock them out.
  const known = await isKnown(parsed.data.email), key = known ? `known:${parsed.data.email}` : parsed.data.email, place = known ? null : await placeOf("login");
  if (await isThrottled(key)) return { error: "Too many failed attempts. Wait 15 minutes and try again." };
  // One password tried on many accounts.
  if (place && (await isThrottled(place, 60))) return { error: SLOW_DOWN };
  // Counted before the password is looked at, so a hundred tries at the same moment count as a hundred.
  await recordFailure(key);
  if (await isThrottled(key, MAX_FAILURES + 1)) return { error: "Too many failed attempts. Wait 15 minutes and try again." };

  const [user] = await db.select().from(users).where(eq(users.email, parsed.data.email));
  // Compare against a dummy hash when there is no account, so timing doesn't reveal which emails exist.
  const valid = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) {
    await recordFailure(place);
    return { error: "Email or password is incorrect" };
  }
  // Asked for only after the right password. Wrong codes count as wrong sign-ins.
  if (user.twoStepAt) {
    const code = formData.get("code");
    if (typeof code !== "string" || !code.trim()) return { step: "code" };
    if (!(await spendCode(user, code))) {
      await recordFailure(place);
      return { step: "code", error: BAD_CODE };
    }
  }
  await clearFailures(key);
  if (!known) await newBrowser(user);

  if (!user.isPlatformAdmin && isPlatformAdminEmail(user.email)) {
    await db.update(users).set({ isPlatformAdmin: true }).where(eq(users.id, user.id));
  }

  await setSession({ userId: user.id });
  await rememberBrowser(user.email);
  const next = formData.get("next");
  redirect(typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : "/dashboard");
}

export async function logout() {
  await forgetDevice((await getSession()).device);
  await clearSession();
  redirect("/login");
}

export async function selectStudio(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  await switchStudio(user.id, String(formData.get("studioId")));
  redirect("/dashboard");
}

async function findOpenInvite(token: string) {
  const [invite] = await db
    .select()
    .from(invitations)
    .where(
      and(
        eq(invitations.token, token),
        isNull(invitations.acceptedAt),
        gt(invitations.expiresAt, new Date()),
      ),
    );
  return invite ?? null;
}

const acceptSchema = z.object({
  token: z.string().min(10),
  name: z.string().trim().optional(),
  password: z.string().optional(),
});

/**
 * Accepts an invitation. A new person sets their name and password here.
 * A person who already has an account must be signed in as the invited email.
 */
export async function acceptInvite(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = acceptSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "This invitation link is not valid" };
  const invite = await findOpenInvite(parsed.data.token);
  if (!invite) return { error: "This invitation has expired or was already used" };

  const current = await getCurrentUser();
  const [existing] = await db.select().from(users).where(eq(users.email, invite.email));

  let userId: string;
  if (existing) {
    if (!current || current.id !== existing.id) {
      return { error: `Sign in as ${invite.email} first, then open this link again.` };
    }
    userId = existing.id;
  } else {
    const name = parsed.data.name ?? "";
    if (name.length < 2) return { error: "Enter your name" };
    const pw = password.safeParse(parsed.data.password ?? "");
    if (!pw.success) return { error: pw.error.issues[0].message };
    const bad = badPassword(pw.data, invite.email);
    if (bad) return { error: bad };
    const [user] = await db
      .insert(users)
      .values({
        name,
        email: invite.email,
        passwordHash: await bcrypt.hash(pw.data, 12),
        isPlatformAdmin: isPlatformAdminEmail(invite.email),
      })
      .returning({ id: users.id });
    userId = user.id;
  }

  await db.transaction(async (tx) => {
    await tx
      .insert(memberships)
      .values({ userId, studioId: invite.studioId, role: invite.role })
      .onConflictDoUpdate({
        target: [memberships.userId, memberships.studioId],
        set: { role: invite.role },
      });
    await tx.update(invitations).set({ acceptedAt: new Date() }).where(eq(invitations.id, invite.id));
  });

  await setSession({ userId, studioId: invite.studioId });
  await rememberBrowser(invite.email);
  redirect(invite.role === "partner" ? "/referrals" : "/dashboard");
}
