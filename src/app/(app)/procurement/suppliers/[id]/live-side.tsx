import { supplierLinkAction } from "@/app/actions/procurement";
import type { Tongue } from "@/lib/say";
import { writesIn } from "@/lib/supplier-tongue";
import { moneyShort } from "@/lib/procurement";
import type { supplierSide } from "@/lib/supplier-link";
import { ActionForm } from "@/components/action-form";
import { CopyLink } from "@/components/copy-link";
import { Card, Field, Input, Select } from "@/components/ui";
import { Section } from "../../parts";

type Props = { s: { id: string; name: string; token: string | null; seenAt: Date | null; lang: "en" | "ar" }; side: Awaited<ReturnType<typeof supplierSide>>; edit: boolean; speaks: Tongue };
/** The page this supplier keeps up to date, what they sell, and what they added. */
export function LiveSide({ s, side, edit, speaks }: Props) {
  const { t, ago, lang, qty } = speaks, message = `${writesIn(s.lang).t("Please confirm your stock and add your products here:")} `;
  return (
    <>
      {(side.fresh.length > 0 || s.token) && (
        <div id="new" className="scroll-mt-20"><Section title={t("New from this supplier")}>
          <Card>
            <ActionForm action={supplierLinkAction} hidden={{ id: s.id }} buttons={edit && side.fresh.length ? [{ label: "Add to the catalogue", intent: "accept" }, { label: "Turn down", intent: "refuse", variant: "ghost", confirm: t("Turn down the ticked products? They are removed.") }] : []}>
              {side.fresh.length === 0 && <p className="text-sm text-neutral-600">{t("Nothing waiting for you. What they add shows here first.")}</p>}
              <ul className="max-h-96 divide-y divide-neutral-200 overflow-y-auto" tabIndex={0} aria-label={t("New products")}>
                {side.fresh.map((x) => (
                  <li key={x.id}><label className="flex items-center gap-3 py-2.5">
                    <input type="checkbox" name="item" value={x.id} defaultChecked disabled={!edit} />
                    {/* eslint-disable-next-line @next/next/no-img-element -- a small stored photo */}
                    {x.image ? <img src={x.image} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <span aria-hidden className="h-10 w-10 shrink-0 rounded-lg border border-black/10 bg-neutral-100" style={x.colour ? { background: x.colour } : undefined} />}
                    <span className="min-w-0 flex-1"><span className="block font-medium" dir="auto">{x.name}</span><span className="block truncate text-sm text-neutral-600" dir="auto">{x.code}, {x.detail}</span></span>
                    <span className="text-sm tabular-nums">{t("{price} per {unit}", { price: moneyShort(x.costFils), unit: x.unit === "pcs" ? t("piece") : lang === "ar" ? t(x.unit) : x.unit })}</span>
                  </label></li>
                ))}
              </ul>
              {edit && side.fresh.length > 0 && <div className="max-w-56"><Field label={t("Your addition on their price, %")}><Input name="markup" inputMode="numeric" defaultValue="45" /></Field></div>}
            </ActionForm>
          </Card>
        </Section></div>
      )}
      <Section title={t("Live stock")}>
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <h3 className="font-semibold">{t("Their page")}</h3>
            <p className="mb-4 mt-1 text-sm text-neutral-600">{s.token ? <>{s.seenAt ? t("Last opened {ago}.", { ago: ago(s.seenAt) }) : t("Not opened yet.")} {side.open ? t("{n} waiting for an answer.", { n: side.open }) : t("Nothing waiting.")}</> : t("Give them a private page to add products and confirm what they have. No login needed. They see only their own products, never your prices or clients.")}</p>
            {s.token && <div className="mb-3 flex flex-wrap gap-2"><CopyLink path={`/supplier/${s.token}`} label={t("Copy link")} /><CopyLink path={`/supplier/${s.token}`} share={`https://wa.me/?text=${encodeURIComponent(message)}`} label={t("WhatsApp")} /></div>}
            {edit && <ActionForm action={supplierLinkAction} hidden={{ id: s.id }} buttons={[s.token ? { label: "Close the page", intent: "close", variant: "ghost" } : { label: "Open a page for them", intent: "open" }]} />}
          </Card>
          <Card>
            <h3 className="font-semibold">{t("What they supply")}</h3>
            <p className="mb-4 mt-1 text-sm text-neutral-600">{side.items ? t("{n} products and finishes, {m} confirmed by them.", { n: qty(side.items), m: qty(side.confirmed) }) : t("Nothing yet. Choose what you buy from them, so questions reach the right people.")}</p>
            {edit && (
              <ActionForm action={supplierLinkAction} hidden={{ id: s.id }} buttons={[{ label: "Add", intent: "supplies", variant: "secondary" }]}>
                <Field label={t("Everything in a category")}><Select name="category"><option value="">{t("None")}</option>{side.categories.map((c) => <option key={c.name} value={c.name}>{c.name} ({c.n})</option>)}</Select></Field>
                <Field label={t("Every finish of a brand")}><Select name="vendor"><option value="">{t("None")}</option>{side.vendors.map((c) => <option key={c.name} value={c.name}>{c.name} ({c.n})</option>)}</Select></Field>
              </ActionForm>
            )}
          </Card>
        </div>
      </Section>
    </>
  );
}
