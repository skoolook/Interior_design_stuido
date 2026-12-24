import Link from "next/link";
import { Card } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="px-4">
      <Card className="mx-auto my-12 max-w-md text-center">
        <h1 className="text-lg font-semibold">We can&apos;t find that page</h1>
        <p className="mt-2 text-sm text-stone-600">It may have been removed, the link may be incomplete, or it belongs to another studio.</p>
        <Link href="/" className="mt-4 inline-block font-medium text-teal-700 hover:underline">Go to Fitwise</Link>
      </Card>
    </main>
  );
}
