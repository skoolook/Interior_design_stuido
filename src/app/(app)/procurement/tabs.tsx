"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

export function Tabs({ tabs }: { tabs: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Procurement" className="mb-8 flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-full bg-neutral-200/70 p-1">
      {tabs.map((t) => {
        const active = t.href === "/procurement" ? pathname === t.href : pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium transition-[background-color,color,box-shadow] duration-300",
              active ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-600 hover:text-neutral-900",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
