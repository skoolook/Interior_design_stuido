import type { Metadata } from "next";
import Link from "next/link";
import { saveVisitHours, switchEnquiryPage } from "@/app/actions/sales";
import { requirePermission } from "@/lib/auth";
import { getStudioSettings } from "@/lib/lead-data";
import { DAY_NAMES } from "@/lib/visits";
import { ActionForm } from "@/components/action-form";
import { CopyLink } from "@/components/copy-link";
import { Card, Field, PageHeader, Select } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { linkClass } from "../../procurement/parts";

export const metadata: Metadata = { title: "Enquiry page and visits" };
const clock = (h: number) => `${h % 12 || 12} ${h < 12 || h === 24 ? "am" : "pm"}`;

export default async function EnquiriesPage() {
  const { studio } = await requirePermission("manage_team");
  const s = await getStudioSettings(studio.id);
  const { t, around, lang } = await tongue(), hour = (h: number) => (lang === "ar" ? `${h % 24}:00` : clock(h));
  return (
    <div {...around}>
      <PageHeader title={t("Enquiry page and visits")} description={t("A client writes at midnight. By morning the lead is scored, someone owns it, and the site visit may already be booked.")} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="text-lg font-semibold tracking-tight">{t("Your enquiry page")}</h2>
          <p className="mb-5 mt-1 text-sm text-neutral-600">{t(s.enquiryToken ? "Put this link in your Instagram profile, on your website, or in a QR code at your showroom." : "A page where clients tell you about their project. Switch it on to get its link.")}</p>
          {s.enquiryToken && <div className="mb-5 flex flex-wrap items-center gap-3 text-sm"><CopyLink path={`/enquire/${s.enquiryToken}`} label={t("Copy link")} /><Link href={`/enquire/${s.enquiryToken}`} target="_blank" className={linkClass}>{t("See it")}</Link></div>}
          <ActionForm action={switchEnquiryPage} buttons={[s.enquiryToken ? { label: "Switch it off", intent: "off", variant: "ghost", confirm: t("Switch it off? The link stops working, and a new one is made next time.") } : { label: "Switch it on", intent: "on" }]} />
          <ul className="mt-6 space-y-2 border-t border-neutral-200 pt-5 text-sm text-neutral-600">
            <li>{t("The lead goes to the next salesperson in turn, who is told at once.")}</li>
            <li>{t("Someone who asked before goes back to the person they know.")}</li>
            <li>{t("The client sees what a fit-out of that size usually costs in the UAE.")}</li>
          </ul>
        </Card>
        <Card>
          <h2 className="text-lg font-semibold tracking-tight">{t("When clients can book a visit")}</h2>
          <p className="mb-5 mt-1 text-sm text-neutral-600">{t("They choose a free hour in the coming two weeks. Hours when their salesperson is already out are left out.")}</p>
          <ActionForm action={saveVisitHours} buttons={[{ label: "Save" }]}>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">{t("Days")}</legend>
              <div className="flex flex-wrap gap-2">
                {DAY_NAMES.map((d, n) => (
                  <label key={d} className="press cursor-pointer rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium has-checked:border-neutral-900 has-checked:bg-neutral-900 has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-neutral-500 has-focus-visible:ring-offset-2">
                    <input type="checkbox" name="days" value={n} defaultChecked={s.visitDays.includes(n)} className="sr-only" />{t(d)}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid grid-cols-2 gap-4">
              <Field label={t("From")}><Select name="from" defaultValue={s.visitFrom}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hour(h)}</option>)}</Select></Field>
              <Field label={t("Until")}><Select name="to" defaultValue={s.visitTo}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h + 1}>{hour(h + 1)}</option>)}</Select></Field>
            </div>
          </ActionForm>
        </Card>
      </div>
    </div>
  );
}
