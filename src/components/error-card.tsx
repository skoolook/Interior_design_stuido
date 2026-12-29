"use client";

import { unstable_isUnrecognizedActionError as isGone } from "next/navigation";
import { useEffect } from "react";
import { Button, Card } from "@/components/ui";

const AGAIN = "fitwise:updated";
/** Fitwise was updated while this page was open, and it asks for something the new version doesn't have. */
const isOld = (e: unknown) => isGone(e) || (e instanceof Error && (e.name === "ChunkLoadError" || /failed to load chunk|loading chunk|dynamically imported module|module factory is not available/i.test(e.message)));

export function ErrorCard({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
    if (!isOld(error)) return;
    // Once only: when a fresh page fails as well, something else is wrong.
    try {
      if (Date.now() - Number(sessionStorage.getItem(AGAIN)) < 60_000) return;
      sessionStorage.setItem(AGAIN, String(Date.now()));
    } catch {
      return;
    }
    location.reload();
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
