import type { Metadata } from "next";
import Link from "next/link";
import { joinTwins, saveCount, sendHeld, takeForJob, tidy } from "@/app/actions/stock";
import { addDays, moneyShort, today } from "@/lib/procurement";
import { procurementContext } from "@/lib/procurement-data";
import { FAULTS, type Fault } from "@/lib/stock";
import { heldGoods, runStore, storeDesk } from "@/lib/stock-service";
import { tongue } from "@/lib/tongue";
import { ActionForm } from "@/components/action-form";
import { Field, Input, PageHeader } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Empty, Section, Stat, linkClass } from "../parts";
import { AskCard } from "./ask-card";

export const metadata: Metadata = { title: "Store" };
const FEW = 8;

export default async function StorePage() {
  const { studioId } = await procurementContext("manage_procurement");
  const speaks = await tongue(), { t, day, qty, ago, around } = speaks;
  await runStore(studioId);
  const [d, held] = await Promise.all([storeDesk(studioId), heldGoods(studioId)]);
  const card = "rounded-3xl border border-black/5 bg-white p-5 shadow-card";
  return (
    <div {...around}>
      <PageHeader title={t("Store")} description={t("What is on your shelves is used first. Fitwise says when something runs low, and has a few shelves counted every week.")} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("Kinds of things")} value={qty(d.kinds)} />
        <Stat label={t("Worth, at cost")} value={moneyShort(d.worthFils)} />
        <Stat label={t("Running low")} value={qty(d.low)} alert={d.groups.some((g) => !g.asked)} />
        <Stat label={t("Written down properly")} value={`${d.ready}%`} hint={d.ready < 100 ? t("The rest is listed below") : undefined} />
      </div>
      {!d.kinds && <div className="mb-6"><Section title={t("Start here")}><p className="p-5 text-sm">{t("Open a product in the catalogue and write down what came in. From then on it is looked after here.")} <Link className={linkClass} href="/catalogue">{t("Catalogue")}</Link></p></Section></div>}

      {held.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-1 text-xl font-semibold tracking-tight">{t("Waiting for their job")}</h2>
          <p className="mb-3 text-sm text-neutral-600">{t("Bought for a job and kept here until the site can take them. They aren't free stock.")}</p>
          <ul className="grid items-start gap-4 lg:grid-cols-2">
            {held.slice(0, 40).map((h) => (
              <li key={h.id} className={card}>
                <div className="flex items-start justify-between gap-2"><h3 className="font-semibold"><Link className={linkClass} href={`/procurement/projects/${h.leadId}`}><bdi>{h.job}</bdi></Link></h3>{h.on < addDays(today(), -14) && <Tag tone="amber">{t("More than two weeks")}</Tag>}</div>
                <p className="text-sm text-neutral-600"><Link className={linkClass} href={`/procurement/orders/${h.poId}`}><bdi>{h.po}</bdi></Link>{t(", ")}{t("came on {day}", { day: day(h.on) })}</p>
                <ul className="mt-3 space-y-1 text-sm">{h.lines.map((l, n) => <li key={n} className="flex justify-between gap-3"><bdi>{l.name}</bdi><span className="shrink-0 text-neutral-600">{l.n < l.of ? t("{n} of {amount} left", { n: qty(l.n), amount: qty(l.of, l.unit) }) : qty(l.n, l.unit)}</span></li>)}</ul>
                {h.planOn && <p className="mt-3 text-sm text-neutral-600">{h.tripOn ? t("A truck takes it to site on {day}.", { day: day(h.tripOn) }) : t("Goes on a truck from {day}, in time for the work.", { day: day(h.planOn) })}</p>}
                <ActionForm key={h.lines.map((l) => l.n).join()} action={sendHeld} hidden={{ id: h.id }} className="mt-3 space-y-3" buttons={[{ label: "It went to site" }]}>
                  {!h.pickedAt && <details className="text-sm">
                    <summary className="font-medium">{t("Only a part went")}</summary>
                    <p className="mt-2 text-neutral-600">{t("Write what went. The rest stays here for the job.")}</p>
                    <div className="mt-3 grid gap-3">{h.lines.map((l) => <Field key={l.id} label={l.name}><Input name={`send:${l.id}`} inputMode="decimal" placeholder={t("up to {amount}", { amount: qty(l.n, l.unit) })} /></Field>)}</div>
                  </details>}
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>
      )}

      {d.offers.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-1 text-xl font-semibold tracking-tight">{t("Use what you have")}</h2>
          <p className="mb-3 text-sm text-neutral-600">{t("Jobs need these, and they are on your shelf.")}</p>
          <ul className="grid items-start gap-4 lg:grid-cols-2">
            {d.offers.slice(0, 12).map((o) => (
              <li key={o.id} className={card}>
                <h3 className="font-semibold"><bdi>{o.p.name}</bdi></h3>
                <p className="text-sm text-neutral-600"><Link className={linkClass} href={`/procurement/projects/${o.i.leadId}`}><bdi>{o.job}</bdi></Link>{o.on && <>{t(", ")}{t("needed on {day}", { day: day(o.on) })}</>}</p>
                <p className="mt-3 text-sm">{t("The job needs {n}. You have {m}.", { n: qty(o.quantity, o.i.unit), m: qty(o.have, o.p.unit) })}</p>
                {!o.all && <p className="mt-1 text-sm font-medium text-amber-800">{t("Only a part is there. Tiles, fabric and paint from another batch can look different.")}</p>}
                {o.asked && <p className="mt-1 text-sm font-medium text-amber-800">{t("Suppliers have been asked for this already.")}</p>}
                <ActionForm action={takeForJob} hidden={{ id: o.id, quantity: String(o.take) }} className="mt-3" buttons={[{ label: "Keep it for this job" }]}>{null}</ActionForm>
              </li>
            ))}
          </ul>
        </section>
      )}

      {d.groups.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-1 text-xl font-semibold tracking-tight">{t("Running low")}</h2>
          <p className="mb-3 text-sm text-neutral-600">{t("How much to ask for is worked out from what you used.")}</p>
          <ul className="grid items-start gap-4 lg:grid-cols-2">
            {d.groups.slice(0, 12).map((g) => (
              <li key={g.supplierId ?? "none"} className={card}>
                <div className="mb-3 flex items-start justify-between gap-2">
                  <h3 className="font-semibold">{g.supplier ? <Link className={linkClass} href={`/procurement/suppliers/${g.supplierId}`}><bdi>{g.supplier}</bdi></Link> : t("No supplier")}</h3>
                  {g.asked && <Tag tone="amber">{t("Asked on {day}", { day: day(g.items[0].askedOn) })}</Tag>}
                </div>
                <ul className="mb-3 divide-y divide-neutral-200 text-sm">
                  {g.items.slice(0, FEW).map((i) => <li key={i.id} className="flex justify-between gap-3 py-2"><Link className={linkClass} href={`/catalogue/${i.id}`}><bdi>{i.name}</bdi></Link><span className="shrink-0 text-neutral-600">{t("{n} left, ask for {m}", { n: qty(i.onHand), m: qty(i.order, i.unit) })}</span></li>)}
                  {g.items.length > FEW && <li className="py-2 text-neutral-600">{t("and {n} more", { n: g.items.length - FEW })}</li>}
                </ul>
                {g.supplierId ? <AskCard ids={g.items.map((i) => i.id)} phone={g.phone} message={g.message} asked={g.asked} /> : <p className="text-sm text-neutral-600">{t("Open each one and choose who sells it.")}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {d.idle.length > 0 && (
        <Section id="idle" title={t("Nobody used these for months")} aside={<span className="text-sm text-neutral-600">{t("Worth {sum}, at cost", { sum: moneyShort(d.idle.reduce((s, i) => s + i.worthFils, 0)) })}</span>}>
          <p className="px-5 pt-4 text-sm text-neutral-600">{t("Offer them on the next job, send them back or sell them. Whoever asks for something like them sees them first.")}</p>
          <ul className="divide-y divide-neutral-100 px-5 pb-3 text-sm">
            {d.idle.slice(0, 20).map((i) => <li key={i.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3"><Link className={linkClass} href={`/catalogue/${i.id}`}><bdi>{i.name}</bdi></Link><span className="text-neutral-600">{qty(i.onHand, i.unit)}{t(", ")}{t("last moved {when}", { when: ago(i.last) })}{t(", ")}{moneyShort(i.worthFils)}</span></li>)}
            {d.idle.length > 20 && <li className="py-3 text-neutral-600">{t("and {n} more", { n: d.idle.length - 20 })}</li>}
          </ul>
        </Section>
      )}

      {d.count.length > 0 && (
        <Section id="count" title={t("Count these this week")} aside={<span className="text-sm text-neutral-600">{t("What is worth most comes round every month.")}</span>}>
          <ActionForm action={saveCount} className="p-5" buttons={[{ label: "Save the count" }]} resetOnOk>
            <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {d.count.map((p) => (
                <li key={p.id}><label className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0"><span className="block font-medium"><bdi>{p.name}</bdi></span><span className="block text-neutral-600"><bdi>{p.code}</bdi>{t(", ")}{p.countedAt ? t("counted {when}", { when: ago(p.countedAt) }) : t("never counted")}</span></span>
                  <span className="flex shrink-0 items-center gap-2"><Input name={`count:${p.id}`} inputMode="decimal" className="w-24" /><bdi className="w-10 text-neutral-600">{p.unit}</bdi></span>
                </label></li>
              ))}
            </ul>
            <p className="text-sm text-neutral-600">{t("Write what you see. Leave blank what you didn't count.")}</p>
          </ActionForm>
        </Section>
      )}

      <Section title={t("Written down properly")} aside={d.faults.length > 0 && <Tag tone="amber">{t("{n} to put in order", { n: d.faults.length })}</Tag>}>
        {!d.faults.length ? <Empty>{t("Everything has one name, a cost, a supplier, a level and the usual unit.")}</Empty> : (
          <div className="p-5">
            {d.fixable > 0 && <div className="mb-5"><p className="mb-3 text-sm">{t("Fitwise can put units, reorder levels and suppliers in order where there is only one right answer.")}</p><ActionForm action={tidy} buttons={[{ label: "Do what you can" }]}>{null}</ActionForm></div>}
            {(Object.keys(FAULTS) as Fault[]).map((f) => {
              const rows = d.faults.filter((x) => x.faults.includes(f));
              return rows.length > 0 && (
                <details key={f} className="border-t border-neutral-200 py-3">
                  <summary className="gap-4 text-sm"><span><span className="font-medium">{t(FAULTS[f].says)}{t(", ")}{rows.length}</span><span className="block text-neutral-600">{t(FAULTS[f].why)}</span></span></summary>
                  <ul className="mt-2 divide-y divide-neutral-100 text-sm">
                    {rows.slice(0, 20).map((x) => (
                      <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                        <Link className={linkClass} href={`/catalogue/${x.id}`}><bdi>{x.name}</bdi>{t(", ")}<bdi>{x.code}</bdi></Link>
                        {f === "twin" && x.keep && <ActionForm action={joinTwins} hidden={{ id: x.id, keep: x.keep.id }} buttons={[{ label: "Join them", variant: "secondary", confirm: "Join these two? The stock moves to the one that stays." }]}>{null}</ActionForm>}
                      </li>
                    ))}
                    {rows.length > 20 && <li className="py-2 text-neutral-600">{t("and {n} more", { n: rows.length - 20 })}</li>}
                  </ul>
                </details>
              );
            })}
          </div>
        )}
      </Section>
    </div>
  );
}
