import type { Metadata } from "next";
import Link from "next/link";
import { saveCampaign } from "@/app/actions/customers";
import { ActionForm } from "@/components/action-form";
import { CopyLink } from "@/components/copy-link";
import { Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { requirePermission } from "@/lib/auth";
import { listCampaigns } from "@/lib/contact-service";
import { CHANNEL_LABEL, aed } from "@/lib/leads";
import { actorOf } from "@/lib/procurement-data";
import { SEGMENTS, SEGMENT_KEYS, segmentInfo } from "@/lib/segments";
import { Tag } from "../../leads/badges";
import { linkClass } from "../../procurement/parts";

export const metadata: Metadata = { title: "Campaigns" };

export default async function CampaignsPage() {
  const ctx = await requirePermission("manage_team");
  const rows = await listCampaigns(actorOf(ctx));
  const fields = (c?: (typeof rows)[number]) => (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Name" hint="Only your team sees it"><Input name="name" required maxLength={120} defaultValue={c?.name} placeholder="For example: villa owners, January" /></Field>
      <Field label="For which customers"><Select name="segment" defaultValue={c?.segment ?? "family_home"}>{SEGMENT_KEYS.map((k) => <option key={k} value={k}>{SEGMENTS[k].label}</option>)}</Select></Field>
      <Field label="Where you put it"><Select name="channel" defaultValue={c?.channel ?? "instagram"}>{Object.entries(CHANNEL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
      <Field label="What you spent on it, AED"><Input name="cost" inputMode="numeric" defaultValue={c?.costAed || ""} /></Field>
    </div>
  );
  return (
    <>
      <PageHeader title="Campaigns" description="A page for each kind of customer, with their questions and their prices. Every lead remembers which one brought them." />
      <Card className="mb-6"><h2 className="mb-4 text-lg font-semibold tracking-tight">New campaign</h2><ActionForm action={saveCampaign} buttons={[{ label: "Make the page", intent: "save" }]} resetOnOk>{fields()}</ActionForm></Card>
      {rows.length === 0 && <p className="text-sm text-neutral-600">Put a campaign&apos;s link in an Instagram profile, an advert, a flyer or a QR code at your stand.</p>}
      <ul className="grid gap-5 lg:grid-cols-2">
        {rows.map((c) => (
          <li key={c.id}>
            <Card>
              <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold tracking-tight">{c.name} {!c.active && <Tag>Closed</Tag>}</h2>
              <p className="text-sm text-neutral-600">{segmentInfo(c.segment).label}, {CHANNEL_LABEL[c.channel]}</p>
              <dl className="mt-5 grid grid-cols-3 gap-4 text-sm [&_dd]:text-xl [&_dd]:font-semibold [&_dd]:tabular-nums [&_dt]:text-neutral-600"><div><dt>Leads</dt><dd>{c.leads}</dd></div><div><dt>Won</dt><dd>{c.won}</dd></div><div><dt>Won value</dt><dd>{c.wonAed ? aed(c.wonAed) : "—"}</dd></div><div><dt>Spent</dt><dd>{c.costAed ? aed(c.costAed) : "—"}</dd></div><div><dt>Per lead</dt><dd>{c.perLead ? aed(c.perLead) : "—"}</dd></div><div><dt>Per job won</dt><dd>{c.perJob ? aed(c.perJob) : "—"}</dd></div></dl>
              <div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
                {c.active && <><CopyLink path={`/enquire/${c.token}`} /><Link className={linkClass} target="_blank" href={`/enquire/${c.token}`}>See the page</Link></>}
                <ActionForm action={saveCampaign} hidden={{ id: c.id }} buttons={[c.active ? { label: "Close the page", intent: "off", variant: "ghost" } : { label: "Open it again", intent: "on", variant: "secondary" }]} />
              </div>
              <details className="mt-4 border-t border-neutral-200 pt-4 text-sm"><summary className="font-medium">Change</summary><ActionForm action={saveCampaign} hidden={{ id: c.id }} className="mt-4" buttons={[{ label: "Save", intent: "save", variant: "secondary" }]}>{fields(c)}</ActionForm></details>
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
