import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader, cx } from "@/components/ui";
import { requireStudio } from "@/lib/auth";
import { activeCampaigns, funnelRows } from "@/lib/contact-service";
import { FIX, FLOW, funnelOf, isSegment, planOf, questionsFor, type Funnel } from "@/lib/funnel";
import { ownPlans } from "@/lib/contact-service";
import { CHANNEL_LABEL, STAGE_LABEL, aed, type Channel } from "@/lib/leads";
import { actorOf } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { SEGMENT_KEYS, segmentInfo } from "@/lib/segments";
import { Section } from "../../procurement/parts";

export const metadata: Metadata = { title: "Sales funnel" };
const TIMES = { "90": "3 months", "180": "6 months", "365": "12 months" } as const;
const pct = (v: number | null) => (v == null ? "—" : `${v}%`);

function Steps({ f }: { f: Funnel }) {
  return (
    <ol className="space-y-2">
      {f.steps.map((s, n) => {
        const before = n ? f.steps[n - 1].n : s.n;
        const worst = f.leak?.stage === FLOW[n - 1];
        return (
          <li key={s.stage} className="grid grid-cols-[6.5rem_1fr_5.5rem] items-center gap-3 text-sm">
            <span>{STAGE_LABEL[s.stage]}</span>
            <span className="block h-7 rounded-lg bg-neutral-100"><span className={cx("grow-x block h-7 rounded-lg", s.stage === "won" ? "bg-neutral-900" : "bg-neutral-500")} style={{ width: `${f.total ? (s.n / f.total) * 100 : 0}%` }} /></span>
            <span className="text-right tabular-nums"><span className="font-semibold">{s.n}</span>{n > 0 && <span className={cx("ml-2", worst ? "font-medium text-red-700" : "text-neutral-600")}>{before ? Math.round((s.n / before) * 100) : 0}%</span>}</span>
          </li>
        );
      })}
    </ol>
  );
}

export default async function FunnelPage({ searchParams }: PageProps<"/customers/funnel">) {
  const ctx = await requireStudio();
  const actor = actorOf(ctx);
  const sp = await searchParams;
  const days = typeof sp.days === "string" && sp.days in TIMES ? (sp.days as keyof typeof TIMES) : "365";
  const kind = isSegment(sp.kind) ? sp.kind : null;
  const [rows, ads, plans] = await Promise.all([funnelRows(actor, Number(days)), activeCampaigns(ctx.studio.id), ownPlans(ctx.studio.id)]);
  const shown = kind ? rows.filter((r) => r.segment === kind) : rows;
  const f = funnelOf(shown);
  const kinds = SEGMENT_KEYS.map((k) => ({ k, f: funnelOf(rows.filter((r) => r.segment === k)) })).filter((x) => x.f.total).sort((a, b) => b.f.wonAed - a.f.wonAed || b.f.total - a.f.total);
  const ways = [...Map.groupBy(shown, (r) => r.channel)].map(([c, l]) => ({ name: CHANNEL_LABEL[c as Channel], f: funnelOf(l) })).sort((a, b) => b.f.total - a.f.total);
  const byAd = ads.map((a) => ({ name: a.name, f: funnelOf(shown.filter((r) => r.campaignId === a.id)) })).filter((x) => x.f.total);
  const at = (p: { days?: string; kind?: string | null }) => `/customers/funnel?${new URLSearchParams({ days: p.days ?? days, ...((p.kind === undefined ? kind : p.kind) && { kind: (p.kind === undefined ? kind : p.kind)! }) })}`;
  const pill = (on: boolean) => cx("press rounded-full border px-4 py-2 text-sm font-medium", on ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white");

  return (
    <>
      <PageHeader title="Sales funnel" description={`${can(ctx.role, "view_all_leads") ? "All leads" : "Your leads"} of the last ${TIMES[days]}: how far they got, and where they are lost.`} />
      <nav aria-label="Time" className="mb-3 flex flex-wrap gap-2">{Object.entries(TIMES).map(([d, l]) => <Link key={d} href={at({ days: d })} aria-current={d === days} className={pill(d === days)}>{l}</Link>)}</nav>
      <nav aria-label="Kind of customer" className="mb-6 flex flex-wrap gap-2"><Link href={at({ kind: null })} aria-current={!kind} className={pill(!kind)}>Everyone</Link>{kinds.map(({ k }) => <Link key={k} href={at({ kind: k })} aria-current={k === kind} className={pill(k === kind)}>{segmentInfo(k).label}</Link>)}</nav>
      <div className="mb-6 grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <Card>
          <h2 className="mb-5 text-lg font-semibold tracking-tight">{kind ? segmentInfo(kind).label : "Every kind of customer"}</h2>
          <Steps f={f} />
          <dl className="mt-8 grid grid-cols-2 gap-5 border-t border-neutral-200 pt-6 text-sm sm:grid-cols-4 [&_dd]:text-xl [&_dd]:font-semibold [&_dd]:tabular-nums [&_dt]:text-neutral-600">
            <div><dt>Win rate</dt><dd>{pct(f.winRate)}</dd></div><div><dt>Usual job</dt><dd>{f.averageAed ? aed(f.averageAed) : "—"}</dd></div><div><dt>Days to win</dt><dd>{f.days ?? "—"}</dd></div><div><dt>Won</dt><dd>{aed(f.wonAed)}</dd></div>
          </dl>
        </Card>
        <div className="space-y-6">
          <Card className="bg-neutral-900 text-white">
            <h2 className="font-semibold">{f.leak ? "Where you lose them" : "No losses yet"}</h2>
            {f.leak ? <><p className="mt-2 text-2xl font-semibold tracking-tight">{f.leak.lost} of {f.lost} at &quot;{STAGE_LABEL[f.leak.stage]}&quot;</p><p className="mt-3 text-sm text-neutral-300">{FIX[f.leak.stage]}</p></> : <p className="mt-2 text-sm text-neutral-300">When a lead is lost, you see here at which step, and what to change.</p>}
          </Card>
          {f.reasons.length > 0 && <Card className="p-5 text-sm"><h2 className="font-semibold">Why</h2><ul className="mt-3 space-y-2">{f.reasons.slice(0, 5).map((r) => <li key={r.reason} className="flex justify-between gap-4"><span>{r.reason}</span><span className="tabular-nums text-neutral-600">{r.n}</span></li>)}</ul></Card>}
          {kind && <Card className="p-5 text-sm"><h2 className="font-semibold">How to win them</h2><p className="mt-2 text-neutral-600">They care about {segmentInfo(kind).cares.toLowerCase()}.</p><p className="mt-4 font-medium">Ask</p><ul className="mt-1 list-disc space-y-1 pl-5">{questionsFor(kind).map((q) => <li key={q.key}>{q.ask}</li>)}</ul><p className="mt-4 font-medium">Then follow up</p><ul className="mt-1 space-y-1">{planOf(kind, plans).map((p) => <li key={p.day}><span className="text-neutral-600">Day {p.day}:</span> {p.say}</li>)}</ul></Card>}
        </div>
      </div>
      {!kind && kinds.length > 0 && <div className="mb-6"><Section title="Kinds of customers, best sellers first"><Rows rows={kinds.map(({ k, f }) => ({ name: segmentInfo(k).label, href: at({ kind: k }), f }))} /></Section></div>}
      <div className="grid gap-6 lg:grid-cols-2">
        {ways.length > 0 && <Section title="Where they came from"><Rows rows={ways} short /></Section>}
        {byAd.length > 0 && <Section title="Campaigns"><Rows rows={byAd} short /></Section>}
      </div>
    </>
  );
}

function Rows({ rows, short }: { rows: { name: string; href?: string; f: Funnel }[]; short?: boolean }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Results">
      <table className="w-full text-sm">
        <thead><tr className="border-b border-neutral-100 text-left text-xs text-neutral-600 [&_th]:px-5 [&_th]:py-3 [&_th]:font-medium"><th>Name</th><th className="text-right">Leads</th>{!short && <><th className="text-right">Open</th><th className="text-right">Called</th></>}<th className="text-right">Won</th><th className="text-right">Win rate</th>{!short && <><th className="text-right">Usual job</th><th className="text-right">Won value</th><th>Lost most at</th></>}</tr></thead>
        <tbody>{rows.map(({ name, href, f }) => <tr key={name} className="border-b border-neutral-100 last:border-0 [&_td]:px-5 [&_td]:py-3 [&_td]:tabular-nums"><td className="font-medium">{href ? <Link className="hover:underline" href={href}>{name}</Link> : name}</td><td className="text-right">{f.total}</td>{!short && <><td className="text-right">{f.open}</td><td className="text-right">{pct(f.called)}</td></>}<td className="text-right">{f.won}</td><td className="text-right">{pct(f.winRate)}</td>{!short && <><td className="whitespace-nowrap text-right">{f.averageAed ? aed(f.averageAed) : "—"}</td><td className="whitespace-nowrap text-right">{f.wonAed ? aed(f.wonAed) : "—"}</td><td className="whitespace-nowrap">{f.leak ? STAGE_LABEL[f.leak.stage] : "—"}</td></>}</tr>)}</tbody>
      </table>
    </div>
  );
}
