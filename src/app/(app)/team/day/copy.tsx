"use client";

import { useState } from "react";
import { useSay } from "@/components/say";
import { Button } from "@/components/ui";

export function CopyText({ text, name }: { text: string; name: string }) {
  const t = useSay();
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button" variant="secondary" aria-label={t("Copy the report of {who}", { who: name })}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 2_000);
        } catch {
          window.prompt(t("Copy this report"), text);
        }
      }}
    >
      {done ? t("Copied") : t("Copy as text")}
    </Button>
  );
}
