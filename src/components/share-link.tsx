"use client";

import { useState } from "react";
import { useSay } from "@/components/say";
import { waNumber } from "@/lib/uae";

const button = "press rounded-full border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium hover:bg-neutral-50";

/** Copies a supplier's private link, or opens WhatsApp or email with it filled in. */
export function ShareLink({
  path,
  message,
  subject,
  phone,
  email,
  speak = false,
}: {
  path: string;
  message: string;
  subject: string;
  phone: string | null;
  email: string | null;
  /** The part around it is in the reader's language. */
  speak?: boolean;
}) {
  const said = useSay(), t = (s: string) => (speak ? said(s) : s);
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const url = () => `${window.location.origin}${path}`;
  const text = () => `${message}\n${url()}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={button}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url());
            setCopied("yes");
          } catch {
            setCopied("failed");
          }
        }}
      >
        {copied === "yes" ? t("Copied") : t("Copy link")}
      </button>
      {phone && (
        <button
          type="button"
          className={button}
          onClick={() =>
            window.open(`https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text())}`, "_blank", "noopener")
          }
        >
          {t("WhatsApp")}
        </button>
      )}
      {email && (
        <button
          type="button"
          className={button}
          onClick={() => {
            window.location.href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text())}`;
          }}
        >
          {t("Email")}
        </button>
      )}
      <a href={path} target="_blank" rel="noreferrer" className="text-xs link">
        {t("Open")}
      </a>
      <span role="status" className="text-xs text-red-700">
        {copied === "failed" && t("Couldn't copy. Open the link and copy it from the address bar.")}
      </span>
    </div>
  );
}
