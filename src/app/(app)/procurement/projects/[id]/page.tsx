import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addItem, importItems, saveProject, signSchedule } from "@/app/actions/procurement";
import { IMPORT_COLUMNS, addDays, lineTotal, money, moneyShort, today } from "@/lib/procurement";
import { SIDES } from "@/lib/buy-check";
import { changesOf, gapsFor, maySign, signsOf } from "@/lib/order-check-service";
import { spentOn } from "@/lib/expense-service";
import { activeSuppliers, getEvents, getProject, getSchedule, getSpend, listOrders, listRfqs, procurementContext } from "@/lib/procurement-data";
import { makers, workshopSet } from "@/lib/workshop-service";
import { db } from "@/db";
import { ActionForm } from "@/components/action-form";
import { readDone } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { Card, Field, Input, PageHeader, Textarea, cx } from "@/components/ui";
import { Material } from "@/components/material";
import { Tag } from "../../../leads/badges";
import { ItemFields } from "../../item-fields";
import { LibraryPick } from "../../library-pick";
import { Empty, EventLog, OrdersTable, Section, Stat, Table, buttonLink, linkClass, num, td } from "../../parts";
import { Changes } from "../../changes";
import { Schedule } from "./schedule";

export const metadata: Metadata = { title: "Job procurement" };

export default async function ProjectPage({ params }: PageProps<"/procurement/projects/[id]">) {
  const { ctx, studioId, costs, manage, approve } = await procurementContext();
  const project = await getProject(studioId, (await params).id);
  if (!project) notFound();
  const { setup, leadId } = project;
  const speaks = await tongue(), { t, day, list, ago, around, back } = speaks;

  // Until a quotation module supplies the figure, start from the contract less the studio's minimum margin.
  const suggested = Math.round(((project.wonValueAed ?? 0) * (100 - ctx.studio.minMarginPct)) / 100);
  const form = (
    <ActionForm action={saveProject} hidden={{ leadId }} buttons={[{ label: setup ? "Save details" : "Start procurement" }]}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={t("Procurement budget (AED, before VAT)")}
          hint={
            setup
              ? approve ? t("Orders that go over it need approval.") : t("Only an owner or sales manager can change this.")
              : t("Suggested: contract value less your {n}% minimum margin. Take off labour and other costs.", { n: ctx.studio.minMarginPct })
          }
        >
          <Input name="budgetFils" inputMode="decimal" readOnly={!!setup && !approve} defaultValue={setup ? setup.budgetFils / 100 : suggested || ""} />
        </Field>
        {approve && (
          <Field label={t("Other costs (AED, before VAT)")} hint={t("Your plan for labour, subcontractors, permits and site costs. Once more than this is really spent, the forecast uses that.")}>
            <Input name="otherCostsFils" inputMode="decimal" defaultValue={setup?.otherCostsFils ? setup.otherCostsFils / 100 : ""} />
          </Field>
        )}
        <Field label={t("Handover date")}><Input name="handoverDate" type="date" defaultValue={setup?.handoverDate ?? ""} /></Field>
        <Field label={t("Site contact")}><Input name="siteContact" defaultValue={setup?.siteContact ?? ""} /></Field>
        <Field label={t("Site contact phone")}><Input name="siteContactPhone" type="tel" defaultValue={setup?.siteContactPhone ?? ""} /></Field>
      </div>
      <Field label={t("Site address")}>
        <Input name="siteAddress" defaultValue={setup ? (setup.siteAddress ?? "") : [project.building, project.community].filter(Boolean).join(", ")} />
      </Field>
      <Field label={t("Delivery instructions")} hint={t("Printed on orders: lift bookings, delivery hours, gate passes.")}>
        <Textarea name="deliveryNotes" rows={2} defaultValue={setup?.deliveryNotes ?? ""} />
      </Field>
    </ActionForm>
  );
  const heading = (
    <>
      <Link href="/procurement" className="text-sm text-neutral-600 hover:text-neutral-900">{back} {t("Procurement")}</Link>
      <Material id={leadId} className="mb-5 mt-3 h-24 rounded-3xl sm:h-36" />
      <PageHeader
        title={project.title}
        description={list([project.client, setup?.siteAddress, setup?.handoverDate && t("Handover {day}", { day: day(setup.handoverDate) })])}
        actions={
          setup && costs && (
            <a href={`/procurement/projects/${leadId}/export`} className={cx(buttonLink, "border border-neutral-300 bg-white hover:bg-neutral-50")}>
              {t("Download schedule (CSV)")}
            </a>
          )
        }
      />
    </>
  );

  if (!setup)
    return (
      <div {...around}>
        {heading}
        {manage ? (
          <Card><h2 className="mb-4 font-semibold">{t("Set up buying for this job")}</h2>{form}</Card>
        ) : (
          <Card><Empty>{t("Buying hasn't started on this job.")}</Empty></Card>
        )}
      </div>
    );

  const [spent, rows, orders, requests, suppliers, spend, events] = await Promise.all([
    costs ? spentOn(studioId, leadId) : [],
    getSchedule(leadId),
    listOrders(studioId, { leadId }),
    costs ? listRfqs(studioId, { leadId }) : [],
    manage ? activeSuppliers(studioId) : [],
    getSpend(leadId),
    getEvents(leadId),
  ]);
  const [people, hourly] = manage ? await Promise.all([makers(studioId), workshopSet(studioId)]) : [[], false];
  const [gaps, signs, changes] = await Promise.all([costs ? gapsFor(db, studioId, rows, speaks) : null, costs && rows.length ? signsOf(db, leadId) : [], costs ? changesOf(studioId, { leadId }) : []]);
  const scheduled = rows.reduce((s, r) => s + (r.budgetRateFils != null ? lineTotal(r.needed, r.budgetRateFils) : 0), 0);
  const left = setup.budgetFils - spend.committed;

  return (
    <div {...around}>
      {heading}
      {costs && (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <Stat label={t("Budget")} value={setup.budgetFils ? moneyShort(setup.budgetFils) : t("Not set")} hint={t("Schedule adds up to {sum}", { sum: moneyShort(scheduled) })} />
          <Stat
            label={t("Ordered")}
            value={moneyShort(spend.committed)}
            hint={setup.budgetFils ? (left >= 0 ? t("{sum} left", { sum: moneyShort(left) }) : t("{sum} over budget", { sum: moneyShort(-left) })) : undefined}
            alert={setup.budgetFils > 0 && left < 0}
          />
          <Stat label={t("Accepted on site")} value={moneyShort(spend.delivered)} hint={t("At order rates")} />
          <Stat label={t("Paid")} value={moneyShort(spend.paid)} hint={t("Before VAT")} />
        </div>
      )}

      {spent.length > 0 && (
        <Section title={t("Spent without an order")} aside={<Link className={`${linkClass} text-sm`} href={`/spending?job=${leadId}`}>{t("Spending")}</Link>}>
          <Table label={t("Spent without an order")} head={[t("For"), { label: t("Receipts"), right: true }, { label: t("Before VAT"), right: true }]}>
            {spent.map((s) => <tr key={s.label}><td className={td}><bdi>{t(s.label)}</bdi></td><td className={num}>{s.n}</td><td className={num}>{money(s.fils)}</td></tr>)}
          </Table>
        </Section>
      )}

      <Section title={t("Material schedule")} aside={<span className="text-sm text-neutral-500">{t(rows.length === 1 ? "{n} item" : "{n} items", { n: rows.length })}</span>}>
        {rows.length === 0 ? (
          <Empty>{manage ? t("Add what this job needs below, or paste it from Excel.") : t("Nothing on the schedule yet.")}</Empty>
        ) : (
          <Schedule
            leadId={leadId}
            // Site staff don't get budget rates, not even in the page data.
            rows={costs ? rows : rows.map((r) => ({ ...r, budgetRateFils: null }))}
            gaps={Object.fromEntries(gaps ?? [])}
            suppliers={suppliers}
            manage={manage}
            costs={costs}
            defaultDue={addDays(today(), 7)}
            makers={people}
            workshop={hourly}
          />
        )}
      </Section>

      {signs.length > 0 && (
        <Section title={t("Looked at before buying")} aside={<Link className={`${linkClass} text-sm`} href="/procurement/checks">{t("All checks")}</Link>}>
          <ul className="grid divide-y divide-neutral-100 lg:grid-cols-3 lg:divide-x lg:divide-y-0 rtl:lg:divide-x-reverse">
            {signs.map((s) => (
              <li key={s.side} className="flex flex-col gap-2 p-5 text-sm">
                <div className="flex items-center justify-between gap-3"><h3 className="font-semibold">{t(SIDES[s.side].label)}</h3><Tag tone={s.state === "ok" ? "solid" : s.state === "changed" ? "amber" : "quiet"}>{t(s.state === "ok" ? "All correct" : s.state === "changed" ? "Look again" : "Not yet")}</Tag></div>
                <p className="text-neutral-600">{t(SIDES[s.side].asks)}.</p>
                {s.by && <p className="text-neutral-600">{t("{who}, {when}", { who: s.by, when: ago(s.at!) })}{s.since > 0 && `. ${t("Changed since: {n}", { n: s.since })}`}</p>}
                {s.state !== "ok" && maySign(ctx.role, s.side) && <ActionForm action={signSchedule} hidden={{ leadId, side: s.side }} className="mt-auto" buttons={[{ label: "I looked, it is right", variant: "secondary" }]}>{null}</ActionForm>}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {changes.length > 0 && <Section title={t("Changed after suppliers knew")}><Changes rows={changes.slice(0, 20)} speaks={speaks} manage={manage} /></Section>}

      {manage && (
        <Card className="mb-6 space-y-2">
          <details open={rows.length === 0}>
            <summary className="font-semibold">{t("Add an item")}</summary>
            <div className="mt-4">
              <ActionForm action={addItem} hidden={{ leadId }} buttons={[{ label: "Add item" }]} resetOnOk><LibraryPick /><ItemFields t={t} /></ActionForm>
            </div>
          </details>
          <details>
            <summary className="font-semibold">{t("Paste from Excel")}</summary>
            <div className="mt-4">
              <ActionForm action={importItems} hidden={{ leadId }} buttons={[{ label: "Import rows" }]} resetOnOk>
                <Field label={t("Rows")} hint={t("Columns in this order: {list}. Only the first three are required.", { list: IMPORT_COLUMNS.map((c) => t(c)).join(speaks.lang === "ar" ? "، " : ", ") })}>
                  <Textarea name="rows" rows={6} required className="font-mono text-xs" />
                </Field>
              </ActionForm>
            </div>
          </details>
        </Card>
      )}

      {requests.length > 0 && (
        <Section title={t("Quote requests")}>
          <Table label={t("Quote requests")} head={[t("Request"), t("Title"), t("Quotes in"), t("Deadline"), t("Status")]}>
            {requests.map((r) => (
              <tr key={r.id}>
                <td className={td}><Link className={linkClass} href={`/procurement/rfqs/${r.id}`}>{r.number}</Link></td>
                <td className={td}><bdi>{r.title}</bdi></td>
                <td className={td}>{t("{n} of {all}", { n: r.quoted, all: r.invited })}</td>
                <td className={`${td} whitespace-nowrap`}>{day(r.dueOn)}</td>
                <td className={td}><Tag tone={r.status === "awarded" ? "solid" : r.status === "open" ? "outline" : "quiet"}>{t({ open: "Open", awarded: "Awarded", cancelled: "Cancelled" }[r.status])}</Tag></td>
              </tr>
            ))}
          </Table>
        </Section>
      )}

      <Section title={t("Purchase orders")}>
        {orders.length ? <OrdersTable orders={orders} costs={costs} showJob={false} speaks={speaks} /> : <Empty>{t("No orders yet.")}</Empty>}
      </Section>

      {manage && (
        <Card className="mb-6">
          <details>
            <summary className="font-semibold">{t("Site and budget details")}</summary>
            <div className="mt-4">{form}</div>
          </details>
        </Card>
      )}
      {costs && <Section title={t("Recent activity")}><EventLog events={events.map((e) => ({ ...e, body: readDone(speaks, e.body) }))} ago={ago} none={t("Nothing yet.")} /></Section>}
    </div>
  );
}
