"use client";

import { useFormStatus } from "react-dom";
import { tryDemo } from "@/app/actions/demo";
import { useSay } from "./say";
import { Button } from "./ui";

function Submit({ className }: { className?: string }) {
  const t = useSay();
  const { pending } = useFormStatus();
  return (
    <Button variant="secondary" disabled={pending} className={className}>
      {t(pending ? "Opening the demo…" : "Try the demo")}
    </Button>
  );
}

export function DemoButton({ className }: { className?: string }) {
  return (
    <form action={tryDemo}>
      <Submit className={className} />
    </form>
  );
}
