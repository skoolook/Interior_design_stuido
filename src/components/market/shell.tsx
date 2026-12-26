import Link from "next/link";
import { getBasket, viewer } from "@/lib/market-viewer";
import { cx } from "@/components/ui";

const link = "press shrink-0 rounded-full px-3 py-2 font-medium text-neutral-700 hover:bg-neutral-200/70";

/** The bar over every page of the marketplace, for shoppers, shops and the desk alike. */
export async function MarketShell({ children }: { children: React.ReactNode }) {
  const [{ user, side, shop, studio, operator }, basket] = await Promise.all([viewer(), getBasket()]);
  const n = basket.items.length;
  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only z-20 rounded-xl bg-white px-4 py-2 font-medium shadow focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      <header className="z-10 border-b md:sticky md:top-0 border-black/5 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6">
          <Link href="/market" className="flex items-center gap-2 font-semibold tracking-tight"><span className="grid h-8 w-8 place-items-center rounded-[10px] bg-neutral-900 text-[13px] text-white">Fw</span>Market</Link>
          <form action="/market" role="search" className="order-last w-full md:order-none md:w-auto md:flex-1">
            <input type="search" name="q" aria-label="Search the marketplace" placeholder="Search sofas, tiles, handles, services" className="w-full rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm placeholder:text-neutral-500 md:max-w-lg" />
          </form>
          <nav aria-label="Marketplace" className="ml-auto flex items-center text-sm">
            <Link href="/market/shops" className={cx(link, "max-sm:hidden")}>Shops</Link>
            {user && <Link href="/market/orders" className={cx(link, "max-sm:hidden")}>Orders</Link>}
            <Link href="/market/basket" className={cx(link, n > 0 && "bg-neutral-900 text-white hover:bg-neutral-700")}>Basket{n > 0 && <span className="tabular-nums"> {n}</span>}</Link>
          </nav>
        </div>
        <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-3 pb-1.5 text-sm sm:px-5">
          {studio && <Link href="/dashboard" className={cx(link, "py-1")}>← {studio.name}</Link>}
          <Link href="/market/shops" className={cx(link, "py-1 sm:hidden")}>Shops</Link>
          {user && <Link href="/market/orders" className={cx(link, "py-1 sm:hidden")}>Orders</Link>}
          <Link href="/sell" className={cx(link, "py-1")}>{shop ? "My shop" : "Sell here"}</Link>
          {operator && <Link href="/market/desk" className={cx(link, "py-1")}>Marketplace desk</Link>}
          {!user && <Link href="/login?next=/market" className={cx(link, "py-1")}>Sign in</Link>}
        </div>
        {side.sample && <p className="bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-950">Sample marketplace. These shops, products and prices are made up, and orders are for practice only.</p>}
      </header>
      <main id="main" className="rise mx-auto max-w-7xl px-4 pb-24 pt-8 sm:px-6 sm:pt-10">{children}</main>
    </div>
  );
}
