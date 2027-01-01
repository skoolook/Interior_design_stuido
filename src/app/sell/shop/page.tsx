import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { viewer } from "@/lib/market-viewer";
import { Card } from "@/components/ui";
import { ShopForm } from "../shop-form";

export const metadata: Metadata = { title: "Shop details" };

export default async function ShopDetails() {
  const { shop } = await viewer();
  if (!shop) redirect("/sell");
  return (
    <div className="max-w-3xl">
      {shop.status === "live" && <p className="mb-4 text-sm"><Link href={`/market/shops/${shop.slug}`} className="link">See your shop as buyers do</Link></p>}
      {shop.sample && <p className="mb-4 text-sm text-neutral-600">Shop details can&apos;t be changed in the shared demo.</p>}
      <Card><ShopForm shop={shop} /></Card>
    </div>
  );
}
