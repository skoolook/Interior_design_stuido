"use client";

import { usePathname } from "next/navigation";
import { useRef } from "react";
import { useArabic, useSay } from "@/components/say";
import { Ask } from "./dashboard/ask";

/** The same box on every page. It knows which lead or job is on screen, so "call them tomorrow" is enough. */
export function AskAnywhere({ chips }: { chips: string[] }) {
  const path = usePathname();
  const t = useSay(), arabic = useArabic();
  const ref = useRef<HTMLDivElement>(null);
  if (path === "/dashboard" || path === "/focus") return null;
  const near = path.match(/^\/(?:leads|projects|design)\/([0-9a-f-]{36})/)?.[1];
  return (
    <>
      <button type="button" popoverTarget="ask" aria-label={t("Ask Fitwise")} className="press fixed right-14 top-2 z-20 grid h-10 w-10 place-items-center rounded-full orb-button border border-black/5 bg-white shadow-card md:bottom-6 md:right-6 md:top-auto md:h-14 md:w-14 print:hidden">
        <span aria-hidden className="orb h-7 w-7 rounded-full md:h-10 md:w-10"><span /><span /><span /></span>
      </button>
      <div
        ref={ref} id="ask" popover="auto" role="dialog" aria-label={t("Ask Fitwise")} {...(arabic && { lang: "ar", dir: "rtl" })}
        onToggle={(e) => e.newState === "open" && ref.current?.querySelector("textarea")?.focus()}
        className="sheet fixed inset-x-2 bottom-2 left-auto right-2 top-auto m-0 h-[min(38rem,80dvh)] w-[min(26rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-[2rem] border border-black/10 bg-white text-neutral-900 shadow-2xl [&:popover-open]:flex md:bottom-6 md:right-6"
      >
        <div className="flex items-center justify-between px-5 pb-1 pt-4">
          <h2 className="text-lg font-semibold tracking-tight">{t("What do you need?")}</h2>
          <button type="button" popoverTarget="ask" popoverTargetAction="hide" aria-label={t("Close")} className="press grid h-9 w-9 place-items-center rounded-full bg-neutral-100 hover:bg-neutral-200"><svg viewBox="0 0 24 24" aria-hidden className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        </div>
        <Ask key={near ?? "any"} chips={near ? [...(arabic ? [] : ["How is this going?", "Call them tomorrow"]), ...chips.slice(0, 1)] : chips} panel near={near} />
      </div>
    </>
  );
}
