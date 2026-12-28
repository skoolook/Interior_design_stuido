import type { Metadata } from "next";
import { Card } from "@/components/ui";

export const metadata: Metadata = { title: "One moment", robots: { index: false } };
export default function SlowPage() {
  return (
    <main className="px-4">
      <Card className="mx-auto my-12 max-w-md text-center">
        <h1 className="text-lg font-semibold">That was a lot of pages</h1>
        <p className="mt-2 text-sm text-neutral-600">Please wait 15 minutes and go on. With your own account there is no such limit.</p>
      </Card>
    </main>
  );
}
