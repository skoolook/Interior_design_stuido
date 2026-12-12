import Link from "next/link";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { invitations, studios, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/roles";
import { Card, Logo } from "@/components/ui";
import { AcceptForm } from "./accept-form";

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const [invite] = await db
    .select({ email: invitations.email, role: invitations.role, studioName: studios.name })
    .from(invitations)
    .innerJoin(studios, eq(studios.id, invitations.studioId))
    .where(and(eq(invitations.token, token), isNull(invitations.acceptedAt), gt(invitations.expiresAt, new Date())));

  let body;
  if (!invite) {
    body = (
      <>
        <h1 className="text-xl font-semibold">Invitation not found</h1>
        <p className="mt-2 text-sm text-stone-600">This link has expired or was already used. Ask the studio to send a new one.</p>
      </>
    );
  } else {
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, invite.email));
    const current = await getCurrentUser();
    const wrongAccount = existing && current?.id !== existing.id;
    body = (
      <>
        <h1 className="text-xl font-semibold">Join {invite.studioName}</h1>
        <p className="mt-2 text-sm text-stone-600">
          You&apos;ve been invited as <strong>{ROLE_LABELS[invite.role]}</strong> ({invite.email}).
        </p>
        {wrongAccount ? (
          <p className="mt-6 text-sm">
            You already have a Fitwise account.{" "}
            <Link href={`/login?next=/invite/${token}`} className="font-medium text-teal-700 hover:underline">
              Sign in as {invite.email}
            </Link>{" "}
            to accept.
          </p>
        ) : (
          <AcceptForm token={token} needsAccount={!existing} />
        )}
      </>
    );
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <Logo className="mb-8" />
      <Card className="w-full max-w-md">{body}</Card>
    </main>
  );
}
