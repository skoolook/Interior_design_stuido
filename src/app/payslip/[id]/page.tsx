import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStudio } from "@/lib/auth";
import { brandStyle } from "@/lib/brand";
import { hoursText } from "@/lib/pay";
import { payslip } from "@/lib/pay-service";
import { money } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { tongue } from "@/lib/tongue";
import { Alert, Card, StudioMark } from "@/components/ui";
import { PrintButton } from "../../po/[token]/print-button";

export const metadata: Metadata = { title: "Payslip", robots: { index: false, follow: false } };

/** One person's salary of one month: for themselves, the owner and the accountant. */
export default async function PayslipPage({ params }: PageProps<"/payslip/[id]">) {
  const ctx = await requireStudio();
  const row = await payslip(actorOf(ctx), (await params).id);
  if (!row) notFound();
  const { line: l, run, pay, joinedOn } = row, { studio } = ctx;
  const { t, day, month, around } = await tongue();
  const whole = l.days >= l.monthDays;
  const rows: [string, string | null, number][] = [
    [t("Basic pay"), whole ? null : t("{n} of {all} days", { n: l.days, all: l.monthDays }), whole ? l.basicFils : pay.earnedFils - Math.round((l.allowanceFils * l.days) / l.monthDays)],
    [t("Allowances"), null, whole ? l.allowanceFils : Math.round((l.allowanceFils * l.days) / l.monthDays)],
    [t("Unpaid days"), String(l.unpaidHalves / 2), -pay.unpaidFils], [t("Extra hours"), hoursText(l.overtimeMinutes), pay.overtimeFils],
    [t("Commission"), null, l.commissionFils], [t("Extra"), l.note, l.extraFils], [t("Deduction"), l.note, -l.lessFils],
  ];
  return (
    <div {...around}>
      <main style={brandStyle(studio.brandColor, studio.name)} className="mx-auto max-w-3xl px-4 py-8 sm:py-12 print:p-0">
        <div className="mb-6 space-y-3 print:hidden">
          {run.status !== "paid" && <Alert kind="error">{t("Not paid yet, so this can still change.")}</Alert>}
          <PrintButton label={t("Print or save as PDF")} />
        </div>
        <Card className="p-6 sm:p-10 print:border-0 print:shadow-none">
          <header className="letterhead flex flex-wrap justify-between gap-6"><div className="letterhead-mark"><StudioMark studio={studio} className="h-12 w-12 text-base" /><span aria-hidden>{studio.name}</span></div>
            <div className="text-sm text-neutral-600 sm:text-end">
              <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">{t("Payslip")}</h1>
              <span className="block">{month(run.month)}</span>
              {run.paidOn && <span className="block">{t("Paid {day}", { day: day(run.paidOn) })}</span>}
            </div>
          </header>
          <div className="mt-10 text-sm">
            <p className="text-lg font-semibold"><bdi>{l.name}</bdi></p>
            {l.job && <p className="text-neutral-600"><bdi>{l.job}</bdi></p>}
            <p className="text-neutral-600">{t("since {day}", { day: day(joinedOn) })}</p>
          </div>
          <dl className="mt-8 divide-y divide-neutral-200 border-y border-neutral-300 text-sm">
            {rows.filter(([, , fils], i) => i === 0 || fils).map(([name, say, fils]) => <div key={name} className="flex justify-between gap-6 py-3"><dt><span className="font-medium">{name}</span>{say && <span className="block text-neutral-600" dir="auto">{say}</span>}</dt><dd className="shrink-0 tabular-nums" dir="ltr">{money(fils)}</dd></div>)}
          </dl>
          <p className="mt-6 flex items-baseline justify-between gap-6 text-xl font-semibold"><span>{t(run.status === "paid" ? "Paid to you" : "Total to pay")}</span><span className="tabular-nums">{money(l.netFils)}</span></p>
        </Card>
      </main>
    </div>
  );
}
