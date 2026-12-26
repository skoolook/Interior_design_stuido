"use client";

import { useState } from "react";
import { Button } from "@/components/ui";

export function CopyText({ text, name }: { text: string; name: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button" variant="secondary" aria-label={`Copy the report of ${name}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 2_000);
        } catch {
          window.prompt("Copy this report", text);
        }
      }}
    >
      {done ? "Copied" : "Copy as text"}
    </Button>
  );
}
