import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { askSample, deleteItem, fillDetails, finishSample, fitPacks, updateItem } from "@/app/actions/procurement";
import { putBack } from "@/app/actions/stock";
import { db } from "@/db";
import { PARAMS, PAPER_LABEL, papersOf } from "@/lib/buy-check";
import { changesOf, gapsFor, paperList, samplesOf } from "@/lib/order-check-service";
import { getItem, procurementContext } from "@/lib/procurement-data";
import { stageOf } from "@/lib/procurement-service";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader, Textarea } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Changes } from "../../changes";
import { ItemFields } from "../../item-fields";
import { Section } from "../../parts";

export const metadata: Metadata = { title: "Edit item" };

export default async function ItemPage({ params }: PageProps<"/procurement/items/[id]">) {
  const { studioId } = await procurementContext("manage_procurement");
  const item = await getItem(studioId, (await params).id);
  if (!item) notFound();
  const speaks = await tongue(), { t, qty, day, list, around, back } = speaks;
  const [found, stage, samples, changes, papers] = await Promise.all([gapsFor(db, studioId, [item], speaks), stageOf(db, item.id), samplesOf(item.id), changesOf(studioId, { itemId: item.id }), paperList(studioId)]);
  const gaps = found.get(item.id) ?? [], ask = gaps.filter((g) => g.param), rest = gaps.filter((g) => !g.param), pack = gaps.find((g) => g.make);
  const needs = papersOf(item, papers.own);
  const [main] = item.mockupOf ? [await getItem(studioId, item.mockupOf)] : [null];
  return (
    <div {...around}>
      <Link href={`/procurement/projects/${item.leadId}`} className="text-sm text-neutral-600 hover:text-neutral-900">{back} {t("Back to the job")}</Link>
      <div className="mt-2" />
      <PageHeader title={item.name} description={item.ordered > 0 ? t("{n} already on order, from your store or being made. Orders and quote requests keep the wording they were sent with.", { n: qty(item.ordered, item.unit) }) : undefined} />
      {gaps.length > 0 && (
        <Card className="mb-6">
          <h2 className="font-semibold">{t("Before it is bought")}</h2>
          {rest.length > 0 && <ul className="mt-3 space-y-1 text-sm">{rest.map((g) => <li key={g.key} className={g.must ? "text-amber-800" : "text-neutral-600"}>{g.say}</li>)}</ul>}
          {pack && <ActionForm action={fitPacks} hidden={{ id: item.id }} className="mt-3" buttons={[{ label: t("Make it {n}", { n: qty(pack.make!, item.unit) }), variant: "secondary" }]}>{null}</ActionForm>}
          {(ask.length > 0 || rest.some((g) => g.key === "spec")) && (
            <ActionForm key={gaps.length} action={fillDetails} hidden={{ id: item.id }} className="mt-4 space-y-4" buttons={[{ label: "Save the details" }]}>
              {ask.length > 0 && <p className="text-sm text-neutral-600">{t("These decide what arrives. What you leave open, each supplier is asked to write with their price.")}</p>}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {ask.map((g) => (
                  <div key={g.key}>
                    <Field label={t(PARAMS[g.param!].label)}><Input name={`param:${g.param}`} maxLength={200} placeholder={PARAMS[g.param!].example} /></Field>
                    <label className="mt-2 flex min-h-8 items-center gap-2 text-sm text-neutral-600"><input type="checkbox" name="skip" value={g.param} className="accent-neutral-900" /> {t("Doesn't matter here")}</label>
                  </div>
                ))}
              </div>
              {rest.some((g) => g.key === "spec") && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="skip" value="spec" className="accent-neutral-900" /> {t("The name says it all")}</label>}
            </ActionForm>
          )}
        </Card>
      )}
      {main && (
        <Card className="mb-6">
          <h2 className="font-semibold">{t("What came out of the sample")}</h2>
          <p className="mb-4 mt-1 text-sm text-neutral-600">{item.mockupDoneAt ? <bdi>{item.mockupNote}</bdi> : t("All of it is ordered only after this is written down. What you change here goes to the real item.")}</p>
          {!item.mockupDoneAt && <ActionForm action={finishSample} hidden={{ id: item.id }} buttons={[{ label: "The sample is approved" }]}>
            <Field label={t("What was changed while it was made")}><Textarea name="note" rows={3} required maxLength={2000} placeholder={t("Nothing, or for example: edge 2 mm thicker, darker stain")} /></Field>
            <Field label={t("Specification for all of it")}><Input name="spec" maxLength={1000} defaultValue={main.spec ?? ""} /></Field>
          </ActionForm>}
        </Card>
      )}
      <Card className="mb-6">
        <ActionForm action={updateItem} hidden={{ id: item.id }} buttons={[{ label: "Save item" }]}><ItemFields t={t} item={item} />{stage !== "planned" && <Field label={t("Why it changes")} hint={t("Suppliers know this item already. Procurement, design, estimation and the project manager are told.")}><Input name="why" maxLength={500} /></Field>}</ActionForm>
      </Card>
      {!item.mockupOf && item.toOrder > 0 && (
        <Card className="mb-6 text-sm">
          <h2 className="mb-1 text-base font-semibold">{t("Papers and samples")}</h2>
          <p className="text-neutral-600">{needs.length ? t("Things like this need: {list}.", { list: list(needs.map((p) => t(PAPER_LABEL[p]))) }) : t("Things like this need no papers.")} <Link className="link" href="/procurement/checks#papers">{t("Change the list")}</Link></p>
          {samples.length > 0 ? samples.map((s) => <p key={s.id} className="mt-2"><Link className="link" href={`/procurement/items/${s.id}`}>{t("The sample")}</Link>{t(", ")}{s.mockupDoneAt ? <>{day(s.mockupDoneAt.toISOString().slice(0, 10))}: <bdi>{s.mockupNote}</bdi></> : t("not finished yet")}</p>)
            : stage !== "ordered" && <ActionForm action={askSample} hidden={{ id: item.id }} className="mt-3" buttons={[{ label: "Ask for a sample first", variant: "secondary" }]}>{null}</ActionForm>}
        </Card>
      )}
      {changes.length > 0 && <Section title={t("What was changed")}><Changes rows={changes} speaks={speaks} one /></Section>}
      {item.stock > 0 && (
        <Card className="mb-6">
          <h2 className="mb-1 font-semibold">{t("From your store")}</h2>
          <p className="mb-4 text-sm text-neutral-600">{t("{n} is kept for this job.", { n: qty(item.stock, item.unit) })}</p>
          <ActionForm action={putBack} hidden={{ id: item.id }} buttons={[{ label: "Put it back on the shelf", variant: "secondary", confirm: t("Put it back? It will be on the list to buy again.") }]}>{null}</ActionForm>
        </Card>
      )}
      {item.ordered === 0 && (
        <Card>
          <ActionForm action={deleteItem} hidden={{ id: item.id }} buttons={[{ label: "Remove from schedule", variant: "danger", confirm: t("Remove {what} from the schedule?", { what: item.name }) }]} />
        </Card>
      )}
    </div>
  );
}
