"use client";

import { useId, useRef, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { useArabic, useSay } from "@/components/say";
import { cx } from "@/components/ui";

const listen = (f: () => void) => { window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); };
/** A long page in a few calm parts. The part is in the address, so a link or the back button finds it again. */
export function Tabs({ tabs, label }: { label: string; tabs: { id: string; label: string; /** Something here needs a look. */ hot?: boolean; content: ReactNode }[] }) {
  const say = useSay(), arabic = useArabic();
  const base = useId();
  const row = useRef<HTMLDivElement>(null);
  const hash = useSyncExternalStore(listen, () => window.location.hash.slice(1), () => "");
  const now = Math.max(0, tabs.findIndex((t) => t.id === hash));
  const go = (n: number) => {
    // With null, Next learns the new address too, so a save stays on this part.
    window.history.replaceState(null, "", `#${tabs[n].id}`);
    window.dispatchEvent(new Event("hashchange"));
  };
  const keys = (e: KeyboardEvent) => {
    const n = e.key === (arabic ? "ArrowLeft" : "ArrowRight") ? now + 1 : e.key === (arabic ? "ArrowRight" : "ArrowLeft") ? now - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
    if (n === null) return;
    e.preventDefault();
    const to = (n + tabs.length) % tabs.length;
    go(to);
    row.current?.querySelectorAll<HTMLElement>("[role=tab]")[to].focus();
  };
  return (
    <>
      <div ref={row} role="tablist" aria-label={label} onKeyDown={keys} className="glide relative z-[5] mb-7 grid max-w-xl rounded-full border border-black/5 bg-white/70 p-1.5 shadow-card backdrop-blur-xl print:hidden" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
        <span aria-hidden className="absolute inset-y-1.5 start-1.5 rounded-full bg-neutral-900 transition-transform duration-500 ease-[cubic-bezier(0.3,1.2,0.4,1)]" style={{ width: `calc((100% - 0.75rem) / ${tabs.length})`, transform: `translateX(${now * (arabic ? -100 : 100)}%)` }} />
        {tabs.map((t, n) => (
          <button key={t.id} type="button" role="tab" id={`${base}${t.id}`} aria-selected={n === now} aria-controls={`${base}${t.id}-p`} tabIndex={n === now ? 0 : -1} onClick={() => go(n)} className={cx("relative rounded-full px-3 py-2.5 text-[15px] font-medium transition-colors duration-300", n === now ? "text-white" : "text-neutral-700 hover:text-neutral-900")}>
            {t.label}{t.hot && <><span aria-hidden className="absolute ms-1.5 mt-0.5 h-2 w-2 rounded-full bg-[#d02020] outline-2 outline-white" /><span className="sr-only">{say(", needs a look")}</span></>}
          </button>
        ))}
      </div>
      {tabs.map((t, n) => <div key={t.id} role="tabpanel" id={`${base}${t.id}-p`} aria-labelledby={`${base}${t.id}`} hidden={n !== now} className={n === now ? "tab-in" : undefined}>{t.content}</div>)}
    </>
  );
}
