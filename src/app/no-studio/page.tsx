import Link from "next/link";
import { redirect } from "next/navigation";
import { logout } from "@/app/actions/auth";
import { requireUser } from "@/lib/auth";
import { shopOf } from "@/lib/marketplace-service";
import { Button, Card, Logo } from "@/components/ui";

export default async function NoStudioPage() {
  const user = await requireUser();
  // People who only sell on the marketplace have a shop and no studio.
  if (await shopOf(user.id)) redirect("/sell");
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4">
      <Logo className="mb-8" />
      <Card className="max-w-md">
        <h1 className="text-xl font-semibold">You&apos;re not part of a studio yet</h1>
        <p className="mt-2 text-sm text-neutral-600">
          Signed in as {user.email}. Ask a studio owner to invite you, then open the link they send.
        </p>
        <p className="mt-4 text-sm"><Link href="/market" className="link">Go to the marketplace</Link></p>
        <form action={logout} className="mt-6">
          <Button variant="secondary">Sign out</Button>
        </form>
      </Card>
    </main>
  );
}
