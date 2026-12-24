"use client";

import { useState } from "react";

const button = "rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-stone-50";

/** Copies a supplier's private link, or opens WhatsApp or email with it filled in. */
export function ShareLink({
  path,
  message,
  subject,
  phone,
  email,
}: {
  path: string;
  message: string;
  subject: string;
  phone: string | null;
  email: string | null;
}) {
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
        {copied === "yes" ? "Copied" : "Copy link"}
      </button>
      {phone && (
        <button
          type="button"
          className={button}
          onClick={() =>
            window.open(`https://wa.me/${phone.replace(/[^0-9]/g, "")}?text=${encodeURIComponent(text())}`, "_blank", "noopener")
          }
        >
          WhatsApp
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
          Email
        </button>
      )}
      <a href={path} target="_blank" rel="noreferrer" className="text-xs font-medium text-teal-700 hover:underline">
        Open
      </a>
      <span role="status" className="text-xs text-red-700">
        {copied === "failed" && "Couldn't copy. Open the link and copy it from the address bar."}
      </span>
    </div>
  );
}
