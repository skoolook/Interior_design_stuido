import type { Metadata } from "next";
import { viewer } from "@/lib/market-viewer";
import { MarketShell } from "@/components/market/shell";

export async function generateMetadata(): Promise<Metadata> {
  // Search engines should never offer made-up products.
  const { side } = await viewer();
  return { title: { default: "Marketplace", template: "%s · Fitwise Market" }, description: "Furniture, finishes and fit-out services from shops across the GCC.", ...(side.sample && { robots: { index: false, follow: false } }) };
}
export default function MarketLayout({ children }: LayoutProps<"/market">) {
  return <MarketShell>{children}</MarketShell>;
}
