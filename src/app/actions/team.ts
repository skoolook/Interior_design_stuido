"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { invitations, memberships, roleEnum, users } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { DEMO_LIMIT, isDemo } from "@/lib/demo-account";
import { leaveTeam } from "@/lib/department-service";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError } from "@/lib/procurement-service";
import { canAssignRole } from "@/lib/roles";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import type { FormState } from "./auth";

const INVITE_DAYS = 7;
/** In the words of whoever asks. */
const said = async (text: string) => readable(await tongue(), text);

const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  role: z.enum(roleEnum.enumValues),
});

export async function inviteMember(_: FormState, formData: FormData): Promise<FormState & { link?: string }> {
  const ctx = await requirePermission("manage_team");
  if (isDemo(ctx.user.email)) return { error: await said(DEMO_LIMIT) };
  const parsed = inviteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: await said(parsed.error.issues[0].message) };
  if (!canAssignRole(ctx.role, parsed.data.role)) return { error: await said("You can't invite someone with that role") };

  const [already] = await db
    .select({ id: memberships.id })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.studioId, ctx.studio.id), eq(users.email, parsed.data.email)));
  if (already) return { error: await said("This person is already in your team") };

  const token = randomBytes(24).toString("base64url");
  await db.insert(invitations).values({
    studioId: ctx.studio.id,
    email: parsed.data.email,
    role: parsed.data.role,
    token,
    invitedById: ctx.user.id,
    expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
  });
  revalidatePath("/team");
  return { ok: await said(`Invitation created for ${parsed.data.email}. Copy the link and send it to them.`), link: `/invite/${token}` };
}

export async function revokeInvite(formData: FormData) {
  const ctx = await requirePermission("manage_team");
  await db
    .delete(invitations)
    .where(
      and(
        eq(invitations.id, String(formData.get("inviteId"))),
        eq(invitations.studioId, ctx.studio.id),
        isNull(invitations.acceptedAt),
      ),
    );
  revalidatePath("/team");
}

async function ownerCount(studioId: string) {
  const owners = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(and(eq(memberships.studioId, studioId), eq(memberships.role, "owner")));
  return owners.length;
}

export async function changeRole(formData: FormData) {
  const ctx = await requirePermission("manage_team");
  const role = z.enum(roleEnum.enumValues).parse(formData.get("role"));
  const membershipId = String(formData.get("membershipId"));
  const [m] = await db
    .select()
    .from(memberships)
    .where(and(eq(memberships.id, membershipId), eq(memberships.studioId, ctx.studio.id)));
  if (!m) return;
  if (!canAssignRole(ctx.role, role) || !canAssignRole(ctx.role, m.role)) return;
  if (m.role === "owner" && role !== "owner" && (await ownerCount(ctx.studio.id)) <= 1) return;
  await db.update(memberships).set({ role }).where(eq(memberships.id, m.id));
  revalidatePath("/team");
}

export async function removeMember(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission("manage_team");
  const membershipId = String(formData.get("membershipId"));
  const [m] = await db
    .select()
    .from(memberships)
    .where(and(eq(memberships.id, membershipId), eq(memberships.studioId, ctx.studio.id)));
  if (!m) return { error: await said("This person isn't in your team any more") };
  if (m.userId === ctx.user.id || !canAssignRole(ctx.role, m.role)) return { error: await said("You can't remove this person") };
  if (m.role === "owner" && (await ownerCount(ctx.studio.id)) <= 1) return { error: await said("A studio needs an owner") };
  try {
    const { name, moved } = await leaveTeam(actorOf(ctx), m.id);
    revalidatePath("/", "layout");
    return { ok: await said(`${name} has left the team. ${moved ? `${moved} open ${moved === 1 ? "thing was" : "things were"} handed to colleagues.` : "Nothing was open."}`) };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: await said(e.message) };
    throw e;
  }
}
