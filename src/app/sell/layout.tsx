import type { Metadata } from "next";
import { SHOP_LABEL } from "@/lib/marketplace";
import { statement } from "@/lib/marketplace-service";
import { viewer } from "@/lib/market-viewer";
import { MarketShell } from "@/components/market/shell";
import { SellTabs } from "./tabs";

export const metadata: Metadata = { title: { default: "Sell", template: "%s · Fitwise Market" } };

export default async function SellLayout({ children }: LayoutProps<"/sell">) {
  const { shop } = await viewer();
  if (!shop) return <MarketShell>{children}</MarketShell>;
  const { open } = await statement(shop.id);
  return (
    <MarketShell>
      <div className="mb-5 flex flex-wrap items-center gap-3"><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{shop.name}</h1><span className="rounded-full bg-neutral-200 px-3 py-1 text-sm font-medium">{SHOP_LABEL[shop.status]}</span></div>
      {shop.status !== "live" && <p role="status" className="mb-6 max-w-2xl rounded-2xl bg-amber-100 px-5 py-4 text-sm text-amber-950">{shop.status === "pending" ? "The marketplace is checking your trade licence. Add your products now, and buyers see them as soon as your shop is approved." : "Buyers can't see your shop right now."}{shop.statusNote && ` ${shop.statusNote}.`}</p>}
      <SellTabs open={open} />
      {children}
    </MarketShell>
  );
}
