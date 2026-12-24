import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { invitations, memberships, users } from "@/db/schema";
import { changeRole, removeMember, revokeInvite } from "@/app/actions/team";
import { requireStudio } from "@/lib/auth";
import { ASSIGNABLE_ROLES, ROLE_LABELS, can, canAssignRole } from "@/lib/roles";
import { Button, Card, PageHeader } from "@/components/ui";
import { InviteForm } from "./invite-form";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const { studio, role, user } = await requireStudio();
  if (role === "partner") redirect("/referrals");
  const manage = can(role, "manage_team");

  const members = await db
    .select({ id: memberships.id, role: memberships.role, userId: users.id, name: users.name, email: users.email })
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
    <>
      <PageHeader title="Team" description={`${members.length} ${members.length === 1 ? "person" : "people"} in ${studio.name}`} />

      {manage && (
        <Card className="mb-8">
          <h2 className="mb-4 font-semibold">Invite someone</h2>
          <InviteForm roles={assignable} />
        </Card>
      )}

      <Card className="p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-stone-200 text-left text-xs uppercase tracking-wider text-stone-500">
              <th className="px-6 py-3 font-medium">Name</th>
              <th className="px-6 py-3 font-medium">Role</th>
              {manage && <th className="px-6 py-3"><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody>
            {members.map((m) => {
              const editable = manage && m.userId !== user.id && canAssignRole(role, m.role);
              return (
                <tr key={m.id} className="border-b border-stone-100 last:border-0">
                  <td className="px-6 py-3">
                    <p className="font-medium">
                      {m.name}
                      {m.userId === user.id && <span className="ml-2 text-xs text-stone-500">(you)</span>}
                    </p>
                    <p className="text-stone-500">{m.email}</p>
                  </td>
                  <td className="px-6 py-3">
                    {editable ? (
                      <form action={changeRole} className="flex gap-2">
                        <input type="hidden" name="membershipId" value={m.id} />
                        <select name="role" aria-label="Role" defaultValue={m.role} className="rounded border border-stone-300 px-2 py-1 text-sm">
                          {assignable.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                        <Button variant="ghost" className="px-2 py-1">
                          Save
                        </Button>
                      </form>
                    ) : (
                      ROLE_LABELS[m.role]
                    )}
                  </td>
                  {manage && (
                    <td className="px-6 py-3 text-right">
                      {editable && (
                        <form action={removeMember}>
                          <input type="hidden" name="membershipId" value={m.id} />
                          <Button variant="danger" className="px-3 py-1">
                            Remove
                          </Button>
                        </form>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      {pending.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-sm font-semibold uppercase tracking-wider text-stone-500">Pending invitations</h2>
          <Card className="p-0">
            <ul>
              {pending.map((inv) => (
                <li key={inv.id} className="flex items-center justify-between border-b border-stone-100 px-6 py-3 text-sm last:border-0">
                  <span>
                    {inv.email} <span className="text-stone-500">· {ROLE_LABELS[inv.role]}</span>
                  </span>
                  <form action={revokeInvite}>
                    <input type="hidden" name="inviteId" value={inv.id} />
                    <Button variant="ghost" className="px-3 py-1">
                      Revoke
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </>
  );
}
