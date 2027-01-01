import Link from "next/link";
import { byDepartment, DEPARTMENTS, OWN } from "@/lib/departments";
import { AREAS } from "@/lib/marketplace";
import { browse, categories, liveShops, SORTS } from "@/lib/marketplace-service";
import { viewer } from "@/lib/market-viewer";
import { Products, Stars } from "@/components/market/bits";
import { Button, Input, Select } from "@/components/ui";

/** Works and services have no department of their own in the catalogue. */
const label = (d: string) => (d === OWN ? "Services and more" : d);

export default async function MarketPage({ searchParams }: PageProps<"/market">) {
  const [{ side }, raw] = await Promise.all([viewer(), searchParams]);
  const get = (k: string) => (typeof raw[k] === "string" ? raw[k].trim().slice(0, 100) : "");
  const f = { q: get("q"), department: get("department"), category: get("category"), area: get("area"), sort: (get("sort") in SORTS ? get("sort") : "popular") as keyof typeof SORTS, max: Math.max(0, Number(get("max")) || 0), stock: get("stock") === "1", page: Math.max(1, Number(get("page")) || 1) };
  const cats = await categories(side);
  const groups = byDepartment(cats);
  const searching = !!(f.q || f.department || f.category || f.area || f.max || f.stock || get("sort"));
  const to = (x: Record<string, string>) => {
    const all: Record<string, string> = { q: f.q, department: f.department, category: f.category, area: f.area, sort: f.sort === "popular" ? "" : f.sort, max: f.max ? String(f.max) : "", stock: f.stock ? "1" : "", ...x };
    return `/market?${new URLSearchParams(Object.entries(all).filter(([, v]) => v))}`;
  };

  if (searching) {
    const found = await browse(side, { q: f.q, department: f.category ? undefined : f.department || undefined, category: f.category || undefined, area: f.area || undefined, inStock: f.stock, maxFils: f.max ? f.max * 100 : undefined, sort: f.sort, page: f.page });
    const dept = f.department || (f.category ? (Object.keys(DEPARTMENTS).find((d) => DEPARTMENTS[d].includes(f.category)) ?? OWN) : "");
    const inside = groups.find(([d]) => d === dept)?.[1] ?? [];
    return (
      <>
        <p className="text-sm text-neutral-600"><Link href="/market" className="hover:underline">Marketplace</Link>{dept && f.category && <> / <Link href={to({ category: "", department: dept, page: "" })} className="hover:underline">{label(dept)}</Link></>}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{f.q ? `“${f.q}”` : f.category || (dept ? label(dept) : "All products")}</h1>
        <p className="mt-1 text-neutral-600" role="status">{found.total.toLocaleString("en-US")} products</p>
        {inside.length > 1 && (
          <nav aria-label="Categories" className="mt-5 flex flex-wrap gap-2">
            {inside.map((c) => <Link key={c.name} href={to({ category: c.name === f.category ? "" : c.name, department: dept, page: "" })} aria-current={c.name === f.category || undefined} className={`press rounded-full px-3.5 py-1.5 text-sm font-medium ${c.name === f.category ? "bg-neutral-900 text-white" : "bg-neutral-200 hover:bg-neutral-300"}`}>{c.name}</Link>)}
          </nav>
        )}
        <form action="/market" className="my-6 flex flex-wrap items-end gap-3 text-sm">
          {(["q", "department", "category"] as const).map((k) => f[k] && <input key={k} type="hidden" name={k} value={f[k]} />)}
          <label>Deliver to<Select name="area" defaultValue={f.area} className="mt-1 w-44"><option value="">Anywhere</option>{AREAS.map((a) => <option key={a}>{a}</option>)}</Select></label>
          <label>Up to AED<Input name="max" inputMode="numeric" defaultValue={f.max || ""} className="mt-1 w-28" /></label>
          <label>Sort<Select name="sort" defaultValue={f.sort} className="mt-1 w-40">{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></label>
          <label className="flex items-center gap-2 py-2.5"><input type="checkbox" name="stock" value="1" defaultChecked={f.stock} className="h-5 w-5 accent-neutral-900" />In stock</label>
          <Button variant="secondary">Show</Button>
        </form>
        {found.rows.length ? <Products rows={found.rows} /> : <p className="rounded-3xl bg-white p-10 text-center text-neutral-600">Nothing matches. Try fewer words or another price.</p>}
        {found.pages > 1 && <nav aria-label="Pages" className="mt-8 flex items-center justify-between text-sm font-medium">{f.page > 1 ? <Link href={to({ page: String(f.page - 1) })} className="link">Previous</Link> : <span />}<span className="text-neutral-600">Page {found.page} of {found.pages.toLocaleString("en-US")}</span>{f.page < found.pages ? <Link href={to({ page: String(f.page + 1) })} className="link">Next</Link> : <span />}</nav>}
      </>
    );
  }

  const [popular, cheap, open] = await Promise.all([browse(side, { inStock: true }), browse(side, { department: "Furniture", sort: "low", inStock: true }), liveShops(side)]);
  return (
    <>
      <section className="pb-12 pt-4 text-center sm:pt-10">
        <h1 className="mx-auto max-w-4xl text-balance text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">Everything for the interior. One basket.</h1>
        <p className="mx-auto mt-5 max-w-xl text-balance text-lg text-neutral-600">{popular.total ? `${cats.reduce((s, c) => s + c.n, 0).toLocaleString("en-US")} products and services from ${open.length} shops.` : "The first shops are on their way."} You buy from the shop, at the shop&apos;s own price.</p>
      </section>
      <section aria-labelledby="departments" className="mb-14">
        <h2 id="departments" className="sr-only">Departments</h2>
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          {groups.map(([d, list], n) => (
            <li key={d}>
              <Link href={`/market?${new URLSearchParams({ department: d })}`} className="lift block h-full overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
                <span aria-hidden className={`mat mat-${["oak", "linen", "marble", "terrazzo", "sage", "fluted", "clay", "brass"][n % 8]} block h-20 sm:h-24`} />
                <span className="block p-4"><span className="block font-semibold leading-snug">{label(d)}</span><span className="text-sm text-neutral-600">{list.reduce((s, c) => s + c.n, 0).toLocaleString("en-US")} products</span></span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {[["Most ordered", popular.rows, "/market?sort=popular"], ["Furniture for less", cheap.rows, "/market?department=Furniture&sort=low"]].map(([title, rows, href]) => (rows as typeof popular.rows).length > 0 && (
        <section key={title as string} className="mb-14">
          <div className="mb-4 flex items-baseline justify-between gap-4"><h2 className="text-2xl font-semibold tracking-tight">{title as string}</h2><Link href={href as string} className="link shrink-0 text-sm">See all</Link></div>
          <Products rows={(rows as typeof popular.rows).slice(0, 8)} />
        </section>
      ))}
      {open.length > 0 && (
        <section aria-labelledby="shops" className="mb-14">
          <div className="mb-4 flex items-baseline justify-between gap-4"><h2 id="shops" className="text-2xl font-semibold tracking-tight">Shops</h2><Link href="/market/shops" className="link shrink-0 text-sm">See all</Link></div>
          <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {open.slice(0, 6).map((s) => <li key={s.id}><Link href={`/market/shops/${s.slug}`} className="lift flex h-full items-center gap-4 rounded-3xl border border-black/5 bg-white p-5 shadow-card"><span aria-hidden className="h-12 w-12 shrink-0 rounded-2xl" style={{ background: s.brandColor }} /><span className="min-w-0"><span className="block font-semibold">{s.name}</span><span className="block text-sm text-neutral-600">{s.n.toLocaleString("en-US")} products</span><Stars stars={s.stars} reviews={s.reviews} /></span></Link></li>)}
          </ul>
        </section>
      )}
      <section className="rounded-3xl bg-neutral-900 p-8 text-white sm:p-12">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Sell to studios, builders and homes across the GCC</h2>
        <p className="mt-3 max-w-xl text-neutral-300">Open a shop, send your price list, and keep your stock up to date from your phone.</p>
        <Link href="/sell" className="press mt-6 inline-block rounded-full bg-white px-6 py-3 font-medium text-neutral-900 hover:bg-neutral-200">Open a shop</Link>
      </section>
    </>
  );
}
