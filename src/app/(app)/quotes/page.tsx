import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { QuotationStatus } from "@/db/schema";
import { requireStudio } from "@/lib/auth";
import { tongue } from "@/lib/tongue";
import { daysBetween, moneyShort, plural, today } from "@/lib/procurement";
import { QUOTE_STATUS_LABEL } from "@/lib/quotes";
import { can } from "@/lib/roles";
import { readable } from "@/lib/made";
import { listQuotes, type QuoteRow } from "@/lib/studio-data";
import { Material } from "@/components/material";
import { PageHeader } from "@/components/ui";
import { Tag } from "../leads/badges";
import { Empty, Section, Stat, Table, linkClass, num, td } from "../procurement/parts";
import { QuoteTag } from "./parts";

export const metadata: Metadata = { title: "Quotations" };

const COLUMNS: [title: string, statuses: QuotationStatus[]][] = [
  ["Being priced", ["requested", "pricing"]],
  ["Needs approval", ["review"]],
  ["Ready to send", ["ready"]],
  ["With the client", ["sent"]],
];

export default async function QuotesPage() {
  const ctx = await requireStudio();
  if (!can(ctx.role, "view_catalogue")) redirect("/dashboard?denied=1");
  const quotes = await listQuotes(ctx), speaks = await tongue(), { t, ago, day, around } = speaks;
  const now = today();
  const value = (rows: QuoteRow[]) => rows.reduce((s, q) => s + q.totals.netFils, 0);
  const has = (...s: QuotationStatus[]) => quotes.filter((q) => s.includes(q.status));
  const accepted = has("accepted");
  const closed = has("accepted", "declined");

  const note = (q: QuoteRow) =>
    q.status === "sent"
      ? q.viewedAt ? t("Opened {when}", { when: ago(q.viewedAt) }) : t("Sent {when}, not opened yet", { when: ago(q.sentAt!) })
      : q.status === "ready"
        ? t("Ready {when}", { when: ago(q.readyAt!) })
        : q.neededOn
          ? t("Needed {when}", { when: day(q.neededOn) })
          : t("Asked {when}", { when: ago(q.createdAt) });

  return (
    <div {...around}>
      <PageHeader title={t("Quotations")} description={t("Where every quotation is, live. Ask for one from the lead's page.")} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("Being priced")} value={String(has("requested", "pricing").length)} hint={t("{n} waiting for approval", { n: has("review").length })} />
        <Stat label={t("Ready to send")} value={String(has("ready").length)} hint={moneyShort(value(has("ready")))} />
        <Stat label={t("With clients")} value={moneyShort(value(has("sent")))} hint={readable(speaks, plural(has("sent").length, "quotation"))} />
        <Stat label={t("Accepted")} value={closed.length ? `${Math.round((accepted.length / closed.length) * 100)}%` : "—"} hint={closed.length ? t("{n} of {m} answered", { n: accepted.length, m: closed.length }) : t("No answers yet")} />
      </div>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map(([title, statuses]) => {
          const rows = has(...statuses);
          return (
            <section key={title} className="rounded-2xl bg-neutral-200/50 p-2" aria-label={t(title)}>
              <h2 className="flex justify-between px-2 pb-2 pt-1 text-sm font-semibold">
                {t(title)} <span className="font-normal text-neutral-600">{rows.length}</span>
              </h2>
              <ul className="space-y-2">
                {rows.map((q) => (
                  <li key={q.id}>
                    <Link href={`/quotes/${q.id}`} className="lift block overflow-hidden rounded-xl border border-black/5 bg-white text-sm shadow-card">
                      <Material id={q.leadId} className="h-10" />
                      <span className="block p-3">
                        <span className="flex justify-between gap-2 font-medium">
                          <span className="min-w-0 truncate"><bdi>{q.client}</bdi></span>
                          {q.neededOn && q.neededOn < now && ["requested", "pricing", "review"].includes(q.status) && <Tag tone="red">{t("{n} d late", { n: daysBetween(q.neededOn, now) })}</Tag>}
                        </span>
                        <span className="block text-xs text-neutral-600">{q.number}{q.version > 1 && t(", version {n}", { n: q.version })}</span>
                        <span className="mt-2 block font-medium tabular-nums">{q.totals.netFils ? moneyShort(q.totals.netFils) : t("Not priced yet")}</span>
                        <span className="mt-1 block text-xs text-neutral-600">{note(q)}</span>
                        <span className="block text-xs text-neutral-600">{["requested", "pricing", "review"].includes(q.status) ? q.estimator ? t("Estimator: {who}", { who: q.estimator }) : t("Estimator: nobody yet") : q.owner ? t("Sales: {who}", { who: q.owner }) : t("Sales: unassigned")}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      <Section title={t("Answered")}>
        {closed.length === 0 ? (
          <Empty>{t("Accepted and declined quotations are kept here.")}</Empty>
        ) : (
          <Table label={t("Answered quotations")} head={[t("Quotation"), t("Client"), t("Answer"), t("When"), { label: t("Before VAT"), right: true }]}>
            {closed.map((q) => (
              <tr key={q.id}>
                <td className={td}><Link className={linkClass} href={`/quotes/${q.id}`}>{q.number}</Link></td>
                <td className={td}><bdi>{q.client}</bdi></td>
                <td className={td}><QuoteTag status={q.status} t={t} /> {q.status === "declined" && <bdi>{t(q.reason ?? "")}</bdi>}</td>
                <td className={`${td} whitespace-nowrap`} title={t(QUOTE_STATUS_LABEL[q.status])}>{ago(q.decidedAt!)}</td>
                <td className={num}>{moneyShort(q.totals.netFils)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Section>
    </div>
  );
}
