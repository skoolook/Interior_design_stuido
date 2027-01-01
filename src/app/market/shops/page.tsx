import type { Metadata } from "next";
import Link from "next/link";
import { liveShops } from "@/lib/marketplace-service";
import { viewer } from "@/lib/market-viewer";
import { Stars } from "@/components/market/bits";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Shops" };

export default async function ShopsPage() {
  const list = await liveShops((await viewer()).side);
  return (
    <>
      <PageHeader title="Shops" description="Every shop shows a trade licence before it can open." />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((s) => (
          <li key={s.id}>
            <Link href={`/market/shops/${s.slug}`} className="lift block h-full overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
              <span aria-hidden className="block h-3" style={{ background: s.brandColor }} />
              <span className="block p-6"><span className="block text-lg font-semibold">{s.name}</span><span className="mt-1 line-clamp-2 text-sm text-neutral-600">{s.about}</span><span className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm"><Stars stars={s.stars} reviews={s.reviews} /><span className="text-neutral-600">{s.n.toLocaleString("en-US")} products</span></span></span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
