"use client";

import { useState } from "react";
import { useSay } from "./say";
import { Button } from "./ui";

/** Copies a private link, or opens an app with the link at the end of the message. */
export function CopyLink({ path, share, label = "Copy link", quiet }: { path: string; share?: string; label?: string; quiet?: boolean }) {
  const say = useSay();
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant={share || quiet ? "secondary" : "primary"}
      onClick={async () => {
        const url = window.location.origin + path;
        if (share) return void window.open(share + encodeURIComponent(url), "_blank", "noopener");
        try {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 2_000);
        } catch {
          window.prompt("Copy this link", url);
        }
      }}
    >
      <span aria-live="polite">{copied ? say("Copied") : label}</span>
    </Button>
  );
}
