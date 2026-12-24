"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { cx } from "@/components/ui";

export function Tabs({ label, tabs }: { label: string; tabs: { href: string; label: string }[] }) {
  const pathname = usePathname();
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    // On a phone the current tab can be off to the side.
    const current = bar.current?.querySelector<HTMLElement>("[aria-current]");
    if (bar.current && current) bar.current.scrollLeft = current.offsetLeft - (bar.current.clientWidth - current.offsetWidth) / 2;
  }, [pathname]);
  return (
    <nav ref={bar} aria-label={label} className="relative mb-8 flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-full bg-neutral-200/70 p-1">
      {tabs.map((t) => {
        const active = t.href === tabs[0].href ? pathname === t.href : pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium transition-[background-color,color,box-shadow] duration-300",
              active ? "bg-white text-neutral-900 shadow-sm dark:bg-neutral-300" : "text-neutral-600 hover:text-neutral-900",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
