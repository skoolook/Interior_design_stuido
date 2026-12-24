import { logout } from "@/app/actions/auth";
import { requireUser } from "@/lib/auth";
import { Button, Card, Logo } from "@/components/ui";

export default async function NoStudioPage() {
  const user = await requireUser();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4">
      <Logo className="mb-8" />
      <Card className="max-w-md">
        <h1 className="text-xl font-semibold">You&apos;re not part of a studio yet</h1>
        <p className="mt-2 text-sm text-neutral-600">
          Signed in as {user.email}. Ask a studio owner to invite you, then open the link they send.
        </p>
        <form action={logout} className="mt-6">
          <Button variant="secondary">Sign out</Button>
        </form>
      </Card>
    </main>
  );
}
