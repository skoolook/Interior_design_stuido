"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

export type NavItem = { href: string; label: string; soon?: string };

export function Nav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex gap-1 overflow-x-auto md:block md:space-y-1">
      {items.map((item) =>
        item.soon ? (
          <span
            key={item.href}
            className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-stone-500"
            title={`Coming in ${item.soon}`}
          >
            {item.label}
            <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-stone-600">
              {item.soon}
            </span>
          </span>
        ) : (
          <Link
            key={item.href}
            href={item.href}
            aria-current={pathname.startsWith(item.href) ? "page" : undefined}
            className={cx(
              "block whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium",
              pathname.startsWith(item.href) ? "bg-teal-50 text-teal-800" : "text-stone-700 hover:bg-stone-100",
            )}
          >
            {item.label}
          </Link>
        ),
      )}
    </nav>
  );
}
