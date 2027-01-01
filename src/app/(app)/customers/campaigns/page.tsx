import type { Metadata } from "next";
import Link from "next/link";
import { saveCampaign } from "@/app/actions/customers";
import { ActionForm } from "@/components/action-form";
import { CopyLink } from "@/components/copy-link";
import { Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { requirePermission } from "@/lib/auth";
import { listCampaigns } from "@/lib/contact-service";
import { CHANNEL_LABEL, aed } from "@/lib/leads";
import { actorOf } from "@/lib/procurement-data";
import { SEGMENTS, SEGMENT_KEYS, segmentInfo } from "@/lib/segments";
import { Tag } from "../../leads/badges";
import { linkClass } from "../../procurement/parts";
import { longer } from "@/components/long";

export const metadata: Metadata = { title: "Campaigns" };

export default async function CampaignsPage({ searchParams }: PageProps<"/customers/campaigns">) {
  const ctx = await requirePermission("manage_team");
  const rows = await listCampaigns(actorOf(ctx));
  const { t, lang, around } = await tongue();
  const shown = longer(await searchParams, t)("campaigns", rows, { step: 20, box: "my-6", text: (c) => c.name });
  const fields = (c?: (typeof rows)[number]) => (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={t("Name")} hint={t("Only your team sees it")}><Input name="name" required maxLength={120} defaultValue={c?.name} placeholder={t("For example: villa owners, January")} /></Field>
      <Field label={t("For which customers")}><Select name="segment" defaultValue={c?.segment ?? "family_home"}>{SEGMENT_KEYS.map((k) => <option key={k} value={k}>{t(SEGMENTS[k].label)}</option>)}</Select></Field>
      <Field label={t("Where you put it")}><Select name="channel" defaultValue={c?.channel ?? "instagram"}>{Object.entries(CHANNEL_LABEL).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</Select></Field>
      <Field label={t("What you spent on it, AED")}><Input name="cost" inputMode="numeric" defaultValue={c?.costAed || ""} /></Field>
    </div>
  );
  return (
    <div {...around}>
      <PageHeader title={t("Campaigns")} description={t("A page for each kind of customer, with their questions and their prices. Every lead remembers which one brought them.")} />
      <Card className="mb-6"><h2 className="mb-4 text-lg font-semibold tracking-tight">{t("New campaign")}</h2><ActionForm action={saveCampaign} buttons={[{ label: "Make the page", intent: "save" }]} resetOnOk>{fields()}</ActionForm></Card>
      {rows.length === 0 && <p className="text-sm text-neutral-600">{t("Put a campaign's link in an Instagram profile, an advert, a flyer or a QR code at your stand.")}</p>}
      {shown.find}
      <ul className="grid gap-5 lg:grid-cols-2">
        {shown.rows.map((c) => (
          <li key={c.id}>
            <Card>
              <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold tracking-tight"><bdi>{c.name}</bdi> {!c.active && <Tag>{t("Closed")}</Tag>}</h2>
              <p className="text-sm text-neutral-600">{t(segmentInfo(c.segment).label)}{lang === "ar" ? "، " : ", "}{t(CHANNEL_LABEL[c.channel])}</p>
              <dl className="mt-5 grid grid-cols-3 gap-4 text-sm [&_dd]:text-xl [&_dd]:font-semibold [&_dd]:tabular-nums [&_dt]:text-neutral-600"><div><dt>{t("Leads")}</dt><dd>{c.leads}</dd></div><div><dt>{t("Won")}</dt><dd>{c.won}</dd></div><div><dt>{t("Won value")}</dt><dd>{c.wonAed ? aed(c.wonAed) : "—"}</dd></div><div><dt>{t("Spent")}</dt><dd>{c.costAed ? aed(c.costAed) : "—"}</dd></div><div><dt>{t("Per lead")}</dt><dd>{c.perLead ? aed(c.perLead) : "—"}</dd></div><div><dt>{t("Per job won")}</dt><dd>{c.perJob ? aed(c.perJob) : "—"}</dd></div></dl>
              <div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
                {c.active && <><CopyLink path={`/enquire/${c.token}`} label={t("Copy link")} /><Link className={linkClass} target="_blank" href={`/enquire/${c.token}`}>{t("See the page")}</Link></>}
                <ActionForm action={saveCampaign} hidden={{ id: c.id }} buttons={[c.active ? { label: "Close the page", intent: "off", variant: "ghost" } : { label: "Open it again", intent: "on", variant: "secondary" }]} />
              </div>
              <details className="mt-4 border-t border-neutral-200 pt-4 text-sm"><summary className="font-medium">{t("Change")}</summary><ActionForm action={saveCampaign} hidden={{ id: c.id }} className="mt-4" buttons={[{ label: "Save", intent: "save", variant: "secondary" }]}>{fields(c)}</ActionForm></details>
            </Card>
          </li>
        ))}
      </ul>
      {shown.more}
    </div>
  );
}
