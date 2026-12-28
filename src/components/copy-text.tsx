"use client";

import { useState } from "react";
import { useSay } from "@/components/say";
import { Button, Input } from "@/components/ui";

/** Something to copy, readable in full, also where copying isn't allowed. */
export function CopyText({ label, value, link = false }: { label: string; value: string; /** A path here: the site's address goes in front. */ link?: boolean }) {
  const t = useSay();
  const [copied, setCopied] = useState(false);
  const text = link && typeof window !== "undefined" ? `${window.location.origin}${value}` : value;
  return (
    <div className="flex gap-2">
      <Input readOnly dir="ltr" aria-label={label} value={text} onFocus={(e) => e.currentTarget.select()} className="font-mono text-sm" />
      <Button type="button" variant="secondary" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}>{copied ? t("Copied") : t("Copy")}</Button>
    </div>
  );
}
