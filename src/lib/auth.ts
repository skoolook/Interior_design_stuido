import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { memberships, studioSettings, studios, users, type Role } from "@/db/schema";
import { coversFor } from "./cover";
import { isDemo } from "./demo-account";
import { forPeople } from "./reading";
import { can, type Permission } from "./roles";
import { getSession, setSession } from "./session";

export function isPlatformAdminEmail(email: string) {
  return (process.env.PLATFORM_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase());
}

/** The signed-in user, or null. Never returns the password hash. */
export const getCurrentUser = cache(async () => {
  const { userId } = await getSession();
  if (!userId) return null;
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      isPlatformAdmin: users.isPlatformAdmin,
    })
    .from(users)
    .where(eq(users.id, userId));
  return user ?? null;
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export const getUserStudios = cache(async (userId: string) => {
  return db
    .select({
      studioId: studios.id,
      name: studios.name,
      kind: studios.kind,
      brandColor: studios.brandColor,
      role: memberships.role,
    })
    .from(memberships)
    .innerJoin(studios, eq(studios.id, memberships.studioId))
    .where(eq(memberships.userId, userId))
    .orderBy(asc(studios.name));
});

export type StudioContext = {
  user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
  studio: typeof studios.$inferSelect;
  role: Role;
  studios: Awaited<ReturnType<typeof getUserStudios>>;
  /** Colleagues who are away, whose leads this person looks after today. */
  covers?: string[];
};

/**
 * The signed-in user plus the studio they are working in and their role there.
 * Every studio-scoped page and action goes through this, so a user can never
 * reach a studio they are not a member of.
 */
export const requireStudio = cache(async (): Promise<StudioContext> => {
  const ctx = await studioOf();
  if (KEYS.some((p) => can(ctx.role, p)) && (await owesTwoStep(ctx))) redirect("/account?two=1");
  return ctx;
});
/** What a stolen password must not open where the studio asks for two-step sign-in. */
export const KEYS = ["approve_spend", "manage_money", "manage_team", "manage_settings"] as const;
const owesTwoStep = async (ctx: StudioContext) =>
  !!(await db.select({ id: users.id }).from(users).innerJoin(studioSettings, eq(studioSettings.studioId, ctx.studio.id)).where(and(eq(users.id, ctx.user.id), isNull(users.twoStepAt), studioSettings.needTwoStep)))[0];
/** Only for the frame around a page and for My account, where two-step sign-in is switched on. */
export const studioOf = cache(async (): Promise<StudioContext> => {
  const user = await requireUser();
  if (isDemo(user.email)) await forPeople();
  const all = await getUserStudios(user.id);
  if (all.length === 0) redirect("/no-studio");

  const { studioId } = await getSession();
  const current = all.find((s) => s.studioId === studioId) ?? all[0];
  const [studio] = await db.select().from(studios).where(eq(studios.id, current.studioId));
  // Everyone else in the team sees every lead already.
  const covers = current.role === "salesperson" ? await coversFor(studio.id, user.id) : [];
  return { user, studio, role: current.role, studios: all, covers };
});

export async function requirePermission(permission: Permission) {
  const ctx = await requireStudio();
  if (!can(ctx.role, permission)) redirect("/dashboard?denied=1");
  return ctx;
}

export async function switchStudio(userId: string, studioId: string) {
  const [m] = await db
    .select()
    .from(memberships)
    .where(and(eq(memberships.userId, userId), eq(memberships.studioId, studioId)));
  if (!m) return false;
  await setSession({ userId, studioId });
  return true;
}
