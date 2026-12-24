"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

export type NavItem = { href: string; label: string; soon?: string };

const ICONS: Record<string, string> = {
  "/dashboard": "M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z",
  "/leads": "M4 5h16l-6 8v6l-4-2v-4z",
  "/surveys": "M4 8h16v8H4zM8 8v3M12 8v4M16 8v3",
  "/designs": "M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3",
  "/quotations": "M6 3h9l4 4v14H6zM9 11h7M9 15h7",
  "/procurement": "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  "/team": "M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 010 6M18 14c2 1 3 3 3 6",
  "/partners": "M9 15l6-6M10 6l2-2a4 4 0 016 6l-2 2M14 18l-2 2a4 4 0 01-6-6l2-2",
  "/referrals": "M9 15l6-6M10 6l2-2a4 4 0 016 6l-2 2M14 18l-2 2a4 4 0 01-6-6l2-2",
  "/settings": "M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4",
  "/admin": "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z",
};

function Icon({ href }: { href: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="hidden h-[18px] w-[18px] shrink-0 md:block"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[href]} />
    </svg>
  );
}

export function Nav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex gap-1 overflow-x-auto md:block md:space-y-0.5 md:overflow-visible">
      {items.map((item) => {
        if (item.soon)
          return (
            <span
              key={item.href}
              className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-neutral-500"
              title={`Coming in ${item.soon}`}
            >
              <Icon href={item.href} />
              <span className="flex-1">{item.label}</span>
              <span className="text-[11px]">{item.soon}</span>
            </span>
          );
        const active = pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "press flex items-center gap-3 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium md:rounded-xl md:px-3",
              active ? "bg-neutral-900 text-white" : "text-neutral-700 hover:bg-neutral-200/70",
            )}
          >
            <Icon href={item.href} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
