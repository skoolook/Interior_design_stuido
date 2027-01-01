import Link from "next/link";
import { Picture } from "@/app/(app)/catalogue/picture";
import { readyText, type OrderStatus } from "@/lib/marketplace";
import type { MarketCard } from "@/lib/marketplace-service";
import { money, moneyShort } from "@/lib/procurement";
import { cx } from "@/components/ui";

/** Whole dirhams when they are whole, so a price is never rounded. */
export const price = (fils: number) => (fils % 100 ? money(fils) : moneyShort(fils));
export const per = (unit: string) => (/^(pcs|piece)$/i.test(unit) ? "" : ` per ${unit}`);

export function Stars({ stars, reviews }: { stars: number | null; reviews?: number }) {
  if (!stars) return <span className="text-sm text-neutral-600">No reviews yet</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <span aria-hidden className="tracking-tight">{"★".repeat(Math.round(stars))}<span className="text-neutral-300">{"★".repeat(5 - Math.round(stars))}</span></span>
      <span><span className="sr-only">Rated </span>{stars.toFixed(1)}<span className="sr-only"> of 5</span>{reviews != null && <span className="text-neutral-600"> ({reviews})</span>}</span>
    </span>
  );
}

export function StatusPill({ status, label }: { status: OrderStatus; label: string }) {
  const tone = status === "placed" ? "bg-amber-100 text-amber-900" : status === "delivered" ? "bg-neutral-900 text-white" : status === "declined" || status === "cancelled" || status === "returned" ? "bg-red-100 text-red-800" : "bg-neutral-200 text-neutral-900";
  return <span className={cx("inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-medium", tone)}>{label}</span>;
}

export function Products({ rows, showShop = true }: { rows: MarketCard[]; showShop?: boolean }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
      {rows.map((p) => (
        <li key={p.id}>
          <Link href={`/market/p/${p.id}`} className="lift flex h-full flex-col overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
            <Picture p={{ name: p.name, imageUrl: p.image, shape: p.shape, widthMm: p.w, depthMm: p.d, heightMm: p.h }} className="h-36 sm:h-44" />
            <span className="flex flex-1 flex-col p-4">
              <span className="line-clamp-2 font-medium leading-snug">{p.name}</span>
              {showShop && <span className="mt-1 text-sm text-neutral-600">{p.shop}</span>}
              <span className="mt-auto block pt-3 font-semibold tabular-nums">{price(p.priceFils)}<span className="text-sm font-normal text-neutral-600">{per(p.unit)}</span></span>
              <span className="text-sm text-neutral-600">{readyText(p)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
