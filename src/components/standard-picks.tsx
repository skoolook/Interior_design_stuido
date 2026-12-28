import Link from "next/link";
import { askForProduct } from "@/app/actions/studio";
import { LEVEL_LABEL, type Level } from "@/lib/levels";
import { moneyShort } from "@/lib/procurement";
import type { Standard } from "@/lib/room-service";
import { ENGLISH, type Tongue } from "@/lib/say";
import { ActionForm } from "@/components/action-form";
import { cx } from "@/components/ui";
import { Picture } from "@/app/(app)/catalogue/picture";

/** One product to offer at each price level. `level` is the one that suits the customer. */
export function StandardPicks({ rows, level, quoteId, bare, tongue: { t, qty } = ENGLISH }: { tongue?: Tongue; rows: Standard[]; /** The page already names the category. */ bare?: boolean; level?: Level; quoteId?: string }) {
  return (
    <div className="space-y-8">
      {rows.map((r) => (
        <section key={r.category} aria-label={t("Standard choices: {category}", { category: t(r.category) })}>
          {!bare && <div className="mb-3 flex items-baseline justify-between gap-4">
            <h3 className="text-lg font-semibold tracking-tight">{t(r.category)}</h3>
            <Link href={`/experience?${new URLSearchParams({ category: r.category })}`} className="text-sm font-medium underline underline-offset-4">{t("See all")}<span className="sr-only"> {t(r.category)}</span></Link>
          </div>}
          <ul className="grid gap-3 sm:grid-cols-3">
            {r.picks.map(({ level: at, left, p }) => (
              <li key={at} className={cx("flex overflow-hidden rounded-3xl border bg-white shadow-card sm:flex-col", at === level ? "border-neutral-900" : "border-black/5")}>
                <Picture p={{ name: p.name, imageUrl: p.image, shape: p.shape, widthMm: p.w, depthMm: p.d, heightMm: p.h }} className="w-28 shrink-0 sm:h-36 sm:w-full" />
                <div className="flex min-w-0 flex-1 flex-col p-4 text-sm">
                  <p className="text-neutral-600">{at === level ? t("{level}, suits this customer", { level: t(LEVEL_LABEL[at]) }) : t(LEVEL_LABEL[at])}</p>
                  <Link href={`/experience/products/${p.id}`} className="mt-0.5 font-medium leading-snug hover:underline"><bdi>{p.name}</bdi></Link>
                  <p className="mt-2 text-lg font-semibold tabular-nums">{moneyShort(p.priceFils)} <span className="text-sm font-normal text-neutral-600">{p.unit === "pcs" ? t("per piece") : t("per {unit}", { unit: t(p.unit) })}</span></p>
                  <p className="mt-auto pt-1 text-neutral-600">{left && left > 0 ? t("{qty} in stock", { qty: qty(left, p.unit) }) : t("Made or bought to order")}</p>
                  {quoteId && <ActionForm action={askForProduct} hidden={{ id: quoteId, productId: p.id, quantity: "1", room: "" }} buttons={[{ label: "Ask for this", variant: "secondary" }]} className="mt-3" />}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
