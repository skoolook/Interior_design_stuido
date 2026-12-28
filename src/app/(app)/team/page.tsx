import { dropTwoStep } from "@/app/actions/account";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { ActionForm } from "@/components/action-form";
import { invitations, memberships, users } from "@/db/schema";
import { changeRole, removeMember, revokeInvite } from "@/app/actions/team";
import { requireStudio } from "@/lib/auth";
import { ASSIGNABLE_ROLES, ROLE_LABELS, can, canAssignRole } from "@/lib/roles";
import { Button, Card, PageHeader, Select } from "@/components/ui";
import { plural } from "@/lib/procurement";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { isDemo } from "@/lib/demo-account";
import { InviteForm } from "./invite-form";
import { NewPassword } from "./new-password";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const { studio, role, user } = await requireStudio();
  if (role === "partner") redirect("/referrals");
  const speaks = await tongue(), { t, around } = speaks;
  const manage = can(role, "manage_team");

  const members = await db
    .select({ id: memberships.id, role: memberships.role, userId: users.id, name: users.name, email: users.email, twoStep: users.twoStepAt })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.studioId, studio.id))
    .orderBy(asc(users.name));

  const pending = manage
    ? await db
        .select()
        .from(invitations)
        .where(
          and(eq(invitations.studioId, studio.id), isNull(invitations.acceptedAt), gt(invitations.expiresAt, new Date())),
        )
    : [];

  const assignable = ASSIGNABLE_ROLES.filter((r) => canAssignRole(role, r));

  return (
    <div {...around}>
      <PageHeader title={t("Team")} description={readable(speaks, `${plural(members.length, "person", "people")} in ${studio.name}`)} />

      {manage && (
        <Card className="mb-8">
          <h2 className="mb-4 font-semibold">{t("Invite someone")}</h2>
          <InviteForm roles={assignable} />
        </Card>
      )}

      <Card className="p-0">
        <ul className="divide-y divide-neutral-100 text-sm">
          {members.map((m) => {
            const editable = manage && m.userId !== user.id && canAssignRole(role, m.role);
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
                <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-neutral-200 text-sm font-semibold text-neutral-700">
                  {m.name.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1 basis-40">
                  <p className="font-medium">
                    <bdi>{m.name}</bdi>
                    {m.userId === user.id && <span className="ms-2 text-xs text-neutral-500">{t("(you)")}</span>}
                  </p>
                  <p className="truncate text-neutral-500"><bdi>{m.email}</bdi></p>
                </div>
                {editable ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <form action={changeRole} className="flex items-center gap-1">
                      <input type="hidden" name="membershipId" value={m.id} />
                      <Select name="role" aria-label={t("Role of {who}", { who: m.name })} defaultValue={m.role} className="w-40 py-1.5">
                        {assignable.map((r) => (
                          <option key={r} value={r}>{t(ROLE_LABELS[r])}</option>
                        ))}
                      </Select>
                      <Button variant="ghost" className="px-3">{t("Save")}</Button>
                    </form>
                    {!isDemo(m.email) && <NewPassword membershipId={m.id} name={m.name} />}
                    {m.twoStep && <ActionForm action={dropTwoStep} hidden={{ membershipId: m.id }} buttons={[{ label: "Switch off two-step", variant: "ghost", confirm: t("Only do this when you are sure it is {who} asking, and they lost their phone. They then sign in with their password alone. They and the owner are told.", { who: m.name }) }]} />}
                    <ActionForm action={removeMember} hidden={{ membershipId: m.id }} buttons={[{ label: "Remove", variant: "danger", confirm: t("Remove {who} from the team? Their open leads, tasks and quotations go to colleagues.", { who: m.name }) }]} />
                  </div>
                ) : (
                  <span className="text-neutral-600">{t(ROLE_LABELS[m.role])}</span>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      {pending.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-sm font-semibold text-neutral-900">{t("Pending invitations")}</h2>
          <Card className="p-0">
            <ul>
              {pending.map((inv) => (
                <li key={inv.id} className="flex flex-wrap items-center gap-2 justify-between border-b border-neutral-100 px-6 py-3 text-sm last:border-0">
                  <span>
                    <bdi>{inv.email}</bdi> <span className="text-neutral-500">· {t(ROLE_LABELS[inv.role])}</span>
                  </span>
                  <form action={revokeInvite}>
                    <input type="hidden" name="inviteId" value={inv.id} />
                    <Button variant="ghost" className="px-3 py-1">
                      {t("Revoke")}
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}
