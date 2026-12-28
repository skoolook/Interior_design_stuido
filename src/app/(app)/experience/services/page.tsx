import type { Metadata } from "next";
import Link from "next/link";
import { addStarter, askForProduct } from "@/app/actions/studio";
import { requirePermission } from "@/lib/auth";
import { moneyShort } from "@/lib/procurement";
import { EDITABLE } from "@/lib/quotes";
import { can } from "@/lib/roles";
import { services } from "@/lib/room-service";
import { SALES_DESK } from "@/lib/leads";
import { getQuote } from "@/lib/studio-data";
import { ActionForm } from "@/components/action-form";
import { Button, Card, Input, PageHeader, Select } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { linkClass } from "../../procurement/parts";

export const metadata: Metadata = { title: "Services A to Z" };

export default async function ServicesPage({ searchParams }: PageProps<"/experience/services">) {
  const ctx = await requirePermission("view_catalogue");
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? sp[k] : "");
  const [q, group, quoteId] = [one("q"), one("group"), one("quote")];
  const [all, quote] = await Promise.all([services(ctx.studio.id), quoteId && SALES_DESK.includes(ctx.role) ? getQuote(ctx, quoteId) : null]);
  const asking = quote && EDITABLE.includes(quote.quote.status) ? quote.quote : null;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = all.filter((s) => (!group || s.category === group) && words.every((w) => `${s.name} ${s.category} ${s.description}`.toLowerCase().includes(w)));
  const letters = [...Map.groupBy(found, (s) => s.name[0].toUpperCase())];
  const groups = [...new Set(all.map((s) => s.category).filter((c): c is string => !!c))].sort();
  const speaks = await tongue(), { t, around, unit, back } = speaks;
  return (
    <div {...around}>
      <Link href={asking ? `/quotes/${asking.id}` : "/experience"} className="text-sm text-neutral-600 hover:text-neutral-900">{back} {asking ? asking.number : t("Experience centre")}</Link>
      <div className="mt-3"><PageHeader title={t("Services, A to Z")} description={asking ? t("One tap asks the estimator to add it to {a}.", { a: asking.number }) : t("Everything we do besides products, with a starting price before VAT.")} /></div>
      <form role="search" className="mb-5 flex flex-wrap gap-2">
        {asking && <input type="hidden" name="quote" value={asking.id} />}
        <Input name="q" type="search" defaultValue={q} placeholder={t("Search {n} services", { n: all.length })} aria-label={t("Search services")} className="min-w-52 flex-1" />
        <Select name="group" defaultValue={group} aria-label={t("Kind of work")} className="w-auto max-w-full"><option value="">{t("All kinds of work")}</option>{groups.map((g) => <option key={g} value={g}>{t(g)}</option>)}</Select>
        <Button>{t("Show")}</Button>
      </form>
      {all.length === 0 && <Card className="text-center"><p>{t("No services yet. Add the library, or mark your own products as labour or a service.")}</p>{can(ctx.role, "manage_catalogue") && <div className="mt-5 inline-block"><ActionForm action={addStarter} buttons={[{ label: "Add the library" }]} /></div>}</Card>}
      {letters.length > 1 && (
        <nav aria-label={t("Letters")} className="sticky top-0 z-10 -mx-2 mb-6 flex flex-wrap gap-1 bg-neutral-50/90 px-2 py-2 backdrop-blur">
          {letters.map(([l]) => <a key={l} href={`#${l}`} className="press grid h-8 w-8 place-items-center rounded-full text-sm font-medium hover:bg-neutral-200">{l}</a>)}
        </nav>
      )}
      {all.length > 0 && found.length === 0 && <p className="text-neutral-600">{t("Nothing matches. Try fewer words.")}</p>}
      {letters.map(([l, rows]) => (
        <section key={l} aria-labelledby={l} className="mb-8 grid gap-x-8 gap-y-2 md:grid-cols-[4rem_1fr]">
          <h2 id={l} className="scroll-mt-28 text-4xl font-semibold tracking-tight">{l}</h2>
          <ul className="divide-y divide-neutral-200 overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
            {rows.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4">
                <div className="min-w-0 flex-1 basis-64"><h3 className="font-medium" dir="auto">{s.name}</h3><p className="text-sm text-neutral-600" dir="auto">{s.description ?? t(s.category ?? "")}</p></div>
                <p className="text-end tabular-nums"><span className="font-semibold">{moneyShort(s.priceFils)}</span> <span className="text-sm text-neutral-600">{s.unit === "pcs" ? t("per piece") : t("per {unit}", { unit: unit(s.unit) })}</span></p>
                {asking && <ActionForm action={askForProduct} hidden={{ id: asking.id, productId: s.id, quantity: "1", room: "" }} buttons={[{ label: "Ask for this", variant: "secondary" }]} />}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="text-sm text-neutral-600"><Link href="/experience" className={linkClass}>{t("Browse products")}</Link></p>
    </div>
  );
}
