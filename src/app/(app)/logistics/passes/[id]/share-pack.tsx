"use client";

import { useState } from "react";
import { useSay } from "@/components/say";

/** On a phone: the PDF with everything goes straight into the mail or chat app. */
export function SharePack({ href, name, text, subject }: { href: string; name: string; text: string; subject: string }) {
  const t = useSay();
  const [say, setSay] = useState<"busy" | "no" | null>(null);
  return (
    <>
      <button type="button" disabled={say === "busy"} className="press rounded-full border border-neutral-300 bg-white px-5 py-2 text-sm font-medium hover:bg-neutral-50" onClick={async () => {
        setSay("busy");
        try {
          const res = await fetch(href);
          if (!res.ok) throw new Error();
          const file = new File([await res.blob()], name, { type: "application/pdf" });
          if (!navigator.canShare?.({ files: [file] })) { setSay("no"); return; }
          await navigator.share({ files: [file], title: subject, text });
          setSay(null);
        } catch (e) { setSay(e instanceof DOMException && e.name === "AbortError" ? null : "no"); }
      }}>{say === "busy" ? t("Getting it ready…") : t("Share from this phone")}</button>
      <span role="status" className="basis-full text-sm text-neutral-600 empty:hidden">{say === "no" && t("This device can't share files. Open the ready email or the PDF instead.")}</span>
    </>
  );
}
