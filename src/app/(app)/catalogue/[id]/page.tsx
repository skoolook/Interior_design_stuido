import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { moveStock, saveProduct, setStandard } from "@/app/actions/studio";
import { requirePermission } from "@/lib/auth";
import { TRADE_LABEL, money } from "@/lib/procurement";
import { activeSuppliers } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { LEVELS, LEVEL_LABEL } from "@/lib/levels";
import { MAKE_LABEL, WAY, makeOf } from "@/lib/made-to-order";
import { MARKET_SEEN, marketCheck, standing } from "@/lib/market";
import { productFiles } from "@/lib/design-service";
import { categories, productPhotos } from "@/lib/room-service";
import { removePhoto } from "@/app/actions/rooms";
import { getProduct, wonJobs } from "@/lib/studio-data";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Empty, Section, Stat, Table, num, td } from "../../procurement/parts";
import { FileList } from "../../design/parts";
import { DesignUpload } from "../../design/upload";
import { PhotoForm } from "../../photo-form";
import { ProductFields } from "../fields";
import { Picture } from "../picture";

export const metadata: Metadata = { title: "Product" };

export default async function ProductPage({ params }: PageProps<"/catalogue/[id]">) {
  const { studio, role } = await requirePermission("view_catalogue");
  const data = await getProduct(studio.id, (await params).id);
  if (!data) notFound();
  const make = makeOf(data.product);
  const { product: p, onHand, moves } = data;
  const manage = can(role, "manage_catalogue");
  const [photos, cats, files] = await Promise.all([productPhotos(p.id), categories(studio.id), productFiles(studio.id, p.id)]);
  const market = marketCheck(p);
  const where = market && standing(p.priceFils, p.unit, market);
  const [suppliers, jobs] = manage ? await Promise.all([activeSuppliers(studio.id), wonJobs(studio.id)]) : [[], []];
  const margin = p.priceFils > 0 ? Math.round(((p.priceFils - p.costFils) / p.priceFils) * 100) : null;
  const speaks = await tongue(), { t, around, ago, qty, unit, list, back } = speaks;
  return (
    <div {...around}>
      <Link href="/catalogue" className="text-sm text-neutral-600 hover:text-neutral-900">{back} {t("Catalogue")}</Link>
      <div className="mt-3 grid gap-6 md:grid-cols-[20rem_1fr]">
        <Card className="overflow-hidden p-0"><Picture p={p} className="h-72" /></Card>
        <div>
          <PageHeader title={p.name} description={list([p.code, p.brand, t(TRADE_LABEL[p.trade]), p.spec, data.supplier])} />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Stat label={t("Price")} value={money(p.priceFils)} hint={p.unit === "pcs" ? t("per piece") : t("per {unit}", { unit: unit(p.unit) })} />
            {can(role, "view_costs") && <Stat label={t("Cost")} value={money(p.costFils)} hint={margin == null ? undefined : t("{n}% margin", { n: margin })} />}
            {!p.labour && <Stat label={t("In stock")} value={p.reorderAt == null ? t("Not stocked") : qty(onHand, p.unit)} hint={p.reorderAt ? t("Reorder at {n}", { n: qty(p.reorderAt) }) : undefined} alert={!!p.reorderAt && onHand <= p.reorderAt} />}
          </div>
          {!p.labour && <div className="mt-5 text-sm"><p className="font-medium">{t(MAKE_LABEL[make])}</p><ol className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-neutral-600">{WAY[make].map((w, n) => <li key={w}>{n + 1}. {t(w)}</li>)}</ol></div>}
          {p.description && <p className="mt-5 max-w-prose" dir="auto">{p.description}</p>}
          {market && (
            <p className="mt-5 rounded-2xl bg-neutral-100 px-4 py-3 text-sm">
              <strong>{t("UAE price check.")}</strong> {t("{what}: AED {a} to {b}", { what: t(market.what), a: market.low.toLocaleString("en-US"), b: market.high.toLocaleString("en-US") })} {market.unit === "pcs" ? t("per piece") : t("per {unit}", { unit: unit(market.unit) })}.{where && ` ${t(where === "within" ? "Yours is inside that range." : where === "below" ? "Yours is below that range." : "Yours is above that range.")}`}
              <span className="block text-neutral-600">{t("A rough guide from public UAE prices in {mon}. Only your team sees this.", { mon: t(MARKET_SEEN) })}</span>
            </p>
          )}
          <p className="mt-4 flex flex-wrap gap-4 text-sm [&_a]:font-medium [&_a]:underline [&_a]:underline-offset-4">
            {p.showcase && p.active && <Link href={`/experience/products/${p.id}`}>{t("See it as a customer")}</Link>}
            {p.shape && p.widthMm && p.depthMm && p.heightMm && <a href={`/catalogue/${p.id}/model`} download>{t("Download 3D model (OBJ)")}</a>}
          </p>
          {!p.active && <p className="mt-4 font-medium text-red-700">{t("Retired: it no longer shows in search.")}</p>}
        </div>
      </div>
      <div className="mt-6">
        {!p.labour && (
          <Section title={t("Stock")}>
            {manage && (
              <div className="border-b border-neutral-200 p-5">
                <ActionForm action={moveStock} hidden={{ id: p.id }} buttons={[{ label: "Update stock" }]} resetOnOk>
                  <div className="grid gap-4 sm:grid-cols-4">
                    <Field label={t("What happened")}><Select name="kind"><option value="in">{t("Came in")}</option><option value="out">{t("Went out")}</option><option value="count">{t("Counted the shelf")}</option></Select></Field>
                    <Field label={t("Quantity ({unit})", { unit: unit(p.unit) })}><Input name="quantity" inputMode="decimal" required /></Field>
                    <Field label={t("Job")}><Select name="leadId"><option value="">{t("None")}</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}</Select></Field>
                    <Field label={t("Note")}><Input name="note" /></Field>
                  </div>
                </ActionForm>
              </div>
            )}
            {moves.length === 0 ? (
              <Empty>{t("No stock movements yet.")}</Empty>
            ) : (
              <Table label={t("Stock movements")} head={[t("When"), t("Who"), t("Job or note"), { label: t("Stock change"), right: true }]}>
                {moves.map((m) => (
                  <tr key={m.id}>
                    <td className={`${td} whitespace-nowrap`}>{ago(m.at)}</td>
                    <td className={td}><bdi>{m.by ?? "—"}</bdi></td>
                    <td className={td}><bdi>{[m.job, m.note].filter(Boolean).join(", ") || "—"}</bdi></td>
                    <td className={num}><bdi dir="ltr">{m.quantity > 0 ? "+" : "−"}{qty(Math.abs(m.quantity))}</bdi> {unit(p.unit)}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Section>
        )}
        {manage && !p.labour && p.showcase && p.active && p.category && (
          <Section title={t("Standard choice")}>
            <div className="p-5">
              <ActionForm action={setStandard} hidden={{ id: p.id }} buttons={[{ label: "Save" }]}>
                <Field label={t("Offer this first in {a}", { a: t(p.category) })} hint={t("Sales sees one product at each price level. Until you choose, the app picks one from your prices and stock.")}><Select name="standard" defaultValue={p.standard ?? ""}><option value="">{t("No")}</option>{LEVELS.map((l) => <option key={l} value={l}>{t(`As the ${LEVEL_LABEL[l].toLowerCase()} choice`)}</option>)}</Select></Field>
              </ActionForm>
            </div>
          </Section>
        )}
        {manage && (
          <Section title={t("Photos")}>
            <div className="p-5">
              {photos.length > 0 && (
                <ul className="mb-4 grid grid-cols-3 gap-3 sm:grid-cols-6">
                  {photos.map((f, n) => (
                    <li key={f.id} className="space-y-2">
                      {/* eslint-disable-next-line @next/next/no-img-element -- small stored photos */}
                      <img src={`/photo/${f.id}`} alt={t("{a}, photo {n}", { a: p.name, n: n + 1 })} className="aspect-square w-full rounded-xl object-cover" />
                      <ActionForm action={removePhoto} hidden={{ id: f.id }} buttons={[{ label: "Remove", variant: "ghost" }]} />
                    </li>
                  ))}
                </ul>
              )}
              <PhotoForm target={{ productId: p.id }} />
            </div>
          </Section>
        )}
        {(manage || files.length > 0) && !p.labour && (
          <Section title={t("3D models, data sheets and certificates")}>
            {files.length > 0 && <FileList files={files} speaks={speaks} />}
            {manage && <div className="p-5"><DesignUpload target={{ productId: p.id }} kinds={["model", "data_sheet", "fire_certificate", "drawing", "other"]} /></div>}
          </Section>
        )}
        {manage && (
          <Section title={t("Details and rates")}>
            <div className="p-5">
              <ActionForm action={saveProduct} hidden={{ id: p.id }} buttons={[{ label: "Save", intent: "save" }, ...(p.active ? [{ label: "Retire", intent: "retire", variant: "danger" as const }] : [])]}>
                <ProductFields t={t} p={p} suppliers={suppliers} categories={cats.map((c) => c.name)} />
              </ActionForm>
            </div>
          </Section>
        )}
      </div>
    </div>
  );
}
