"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

export function SellTabs({ open }: { open: number }) {
  const path = usePathname();
  return (
    <nav aria-label="Your shop" className="mb-8 flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-neutral-200/70 p-1 text-sm font-medium">
      {[["/sell", "Orders"], ["/sell/products", "Products"], ["/sell/money", "Sales and commission"], ["/sell/shop", "Shop details"]].map(([href, label]) => {
        const on = href === "/sell" ? path === href : path.startsWith(href);
        return <Link key={href} href={href} aria-current={on ? "page" : undefined} className={cx("press shrink-0 rounded-full px-4 py-1.5", on ? "bg-white shadow-card" : "text-neutral-700 hover:text-neutral-900")}>{label}{href === "/sell" && open > 0 && <span className="ml-1.5 rounded-full bg-neutral-900 px-1.5 text-xs text-white">{open}</span>}</Link>;
      })}
    </nav>
  );
}
