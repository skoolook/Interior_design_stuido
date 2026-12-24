"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

export function Tabs({ tabs }: { tabs: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Procurement" className="mb-6 flex gap-1 overflow-x-auto border-b border-stone-200">
      {tabs.map((t) => {
        const active = t.href === "/procurement" ? pathname === t.href : pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium",
              active ? "border-teal-700 text-teal-800" : "border-transparent text-stone-600 hover:text-stone-900",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
