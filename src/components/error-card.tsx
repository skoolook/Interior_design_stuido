"use client";

import { useEffect } from "react";
import { Button, Card } from "@/components/ui";

export function ErrorCard({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : null;
  return (
    <Card className="mx-auto my-12 max-w-md text-center" role="alert">
      <h1 className="text-lg font-semibold">This page couldn&apos;t load</h1>
      <p className="mt-2 text-sm text-neutral-600">Your saved work is safe. Try again, and if it keeps happening, send us the code below.</p>
      {digest && <p className="mt-2 font-mono text-xs text-neutral-500">{digest}</p>}
      <Button className="mt-4" onClick={() => retry()}>Try again</Button>
    </Card>
  );
}
