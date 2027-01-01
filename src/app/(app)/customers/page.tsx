import type { Metadata } from "next";
import Link from "next/link";
import { addContact, addPastClients, changeContact, shareOut, takeBack } from "@/app/actions/customers";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader, Select, cx } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { requireStudio } from "@/lib/auth";
import { contactSums, listContacts } from "@/lib/contact-service";
import { SOURCES, STATUS, type Source } from "@/lib/contacts";
import { sellingMembers } from "@/lib/lead-data";
import { SELLING_ROLES, canAssign } from "@/lib/leads";
import { actorOf } from "@/lib/procurement-data";
import { SEGMENTS, SEGMENT_KEYS, segmentInfo } from "@/lib/segments";
import { Tag } from "../leads/badges";
import { Empty, Section } from "../procurement/parts";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Customer database" };
const one = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);

export default async function CustomersPage({ searchParams }: PageProps<"/customers">) {
  const ctx = await requireStudio();
  const actor = actorOf(ctx), { t, qty, day, ago, list: line, lang, around } = await tongue();
  const sp = await searchParams;
  const f = { q: one(sp.q), segment: one(sp.segment), status: one(sp.status) && one(sp.status)! in STATUS ? one(sp.status) : undefined, owner: one(sp.owner) };
  const runs = canAssign(ctx.role);
  const [sums, list, team] = await Promise.all([contactSums(actor), listContacts(actor, { ...f, page: Number(one(sp.page)) || 1 }), runs ? sellingMembers(ctx.studio.id) : []]);
  const all = sums.reduce((s, r) => ({ all: s.all + r.all, free: s.free + r.free, leads: s.leads + r.leads, later: s.later + r.later }), { all: 0, free: 0, leads: 0, later: 0 });
  const link = (patch: Record<string, string | undefined>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries({ ...f, ...patch })) if (v) p.set(k, v); return `/customers${p.size ? `?${p}` : ""}`; };
  const kinds = <><option value="">{t("Not known")}</option>{SEGMENT_KEYS.map((k) => <option key={k} value={k}>{t(SEGMENTS[k].label)}</option>)}</>;
  const share = (r: number, total: number) => `${total ? Math.max(r ? 2 : 0, Math.round((r / total) * 100)) : 0}%`;

  return (
    <div {...around}>
      <PageHeader title={t(runs ? "Customer database" : "My customers")} description={t(runs ? "Everyone who may need an interior, sorted by kind, each with someone who calls them." : "The people given to you, and those you added.")} />
      <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4 [&>div]:rounded-3xl [&>div]:border [&>div]:border-black/5 [&>div]:bg-white [&>div]:p-5 [&>div]:shadow-card [&_dd]:text-3xl [&_dd]:font-semibold [&_dd]:tracking-tight [&_dd]:tabular-nums [&_dt]:text-sm [&_dt]:text-neutral-600">
        <div><dt>{t("People")}</dt><dd>{all.all.toLocaleString("en-US")}</dd></div>
        <div><dt>{t(runs ? "Nobody calls them yet" : "To call later")}</dt><dd>{(runs ? all.free : all.later).toLocaleString("en-US")}</dd></div>
        <div><dt>{t("Became leads")}</dt><dd>{all.leads.toLocaleString("en-US")}</dd></div>
        <div><dt>{t("Turned into leads")}</dt><dd>{all.all ? Math.round((all.leads / all.all) * 100) : 0}%</dd></div>
      </dl>

      <div className="mb-6 grid items-start gap-6 lg:grid-cols-2">
        {runs && (
          <Card>
            <h2 className="mb-4 text-lg font-semibold tracking-tight">{t("Fill the database")}</h2>
            <ImportForm />
            <div className="mt-6 border-t border-neutral-200 pt-5">
              <ActionForm action={addPastClients} buttons={[{ label: "Add past clients and lost leads", variant: "secondary" }]}><p className="text-sm text-neutral-600">{t("People whose job or enquiry ended three months ago or more. They know you, so they are the easiest calls.")}</p></ActionForm>
            </div>
          </Card>
        )}
        <div className="space-y-6">
          {runs && all.free > 0 && (
            <Card>
              <h2 className="text-lg font-semibold tracking-tight">{t("Share them out")}</h2>
              <p className="mb-4 mt-1 text-sm text-neutral-600">{t("{n} people have nobody yet. Those who agreed to be contacted go first.", { n: qty(all.free) })}</p>
              <ActionForm action={shareOut} buttons={[{ label: "Share out" }]}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("Kind of customer")}><Select name="segment" defaultValue=""><option value="">{t("Everyone")}</option>{sums.filter((s) => s.segment && s.free).map((s) => <option key={s.segment} value={s.segment!}>{t(segmentInfo(s.segment!).label)} ({s.free})</option>)}</Select></Field>
                  <Field label={t("How many each")}><Input name="each" type="number" min={1} max={1000} defaultValue={50} /></Field>
                </div>
                <fieldset><legend className="mb-2 text-sm font-medium">{t("Who calls")}</legend><div className="flex flex-wrap gap-2">{team.map((m) => <label key={m.id} className="press cursor-pointer rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium has-checked:border-neutral-900 has-checked:bg-neutral-900 has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-neutral-500"><input type="checkbox" name="people" value={m.id} className="sr-only" /><bdi>{m.name}</bdi></label>)}</div></fieldset>
              </ActionForm>
            </Card>
          )}
          <Card>
            <details open={!runs && !all.all}>
              <summary className="text-lg font-semibold tracking-tight">{t("Add one person")}</summary>
              <ActionForm action={addContact} className="mt-4" buttons={[{ label: "Add" }]} resetOnOk>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("Name")}><Input name="name" required maxLength={200} /></Field>
                  <Field label={t("Company")}><Input name="company" maxLength={200} /></Field>
                  <Field label={t("Phone")}><Input name="phone" type="tel" dir="ltr" maxLength={40} /></Field>
                  <Field label={t("Email")}><Input name="email" type="email" dir="ltr" maxLength={200} /></Field>
                  <Field label={t("Kind of customer")}><Select name="segment" defaultValue="">{kinds}</Select></Field>
                  <Field label={t("Where did you meet?")}><Select name="source" defaultValue="walk_in">{Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</Select></Field>
                  <Field label={t("Area")}><Input name="community" maxLength={200} /></Field>
                  <Field label={t("Note")}><Input name="note" maxLength={2000} /></Field>
                </div>
                <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="agreed" className="mt-0.5 h-5 w-5" /> <span>{t("They agreed that we may contact them")}</span></label>
                {runs ? SELLING_ROLES.includes(ctx.role) && <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="mine" className="mt-0.5 h-5 w-5" /> <span>{t("I call them myself")}</span></label> : <input type="hidden" name="mine" value="on" />}
              </ActionForm>
            </details>
          </Card>
          {runs && team.length > 0 && (
            <Card>
              <details>
                <summary className="text-lg font-semibold tracking-tight">{t("Take a list back")}</summary>
                <ActionForm action={takeBack} className="mt-4" buttons={[{ label: "Take back", variant: "secondary", confirm: t("Take back everyone this person hasn't finished with?") }]}>
                  <Field label={t("Whose list")} hint={t("For holidays, or when someone leaves. Leads stay with them.")}><Select name="userId">{team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
                </ActionForm>
              </details>
            </Card>
          )}
        </div>
      </div>

      {sums.length > 0 && (
        <div className="mb-6"><Section title={t("By kind of customer")}>
          <ul className="divide-y divide-neutral-100">
            {sums.map((s) => (
              <li key={s.segment ?? "none"}>
                <Link href={link({ segment: s.segment ?? "none", page: undefined })} className="grid gap-2 px-5 py-3.5 text-sm hover:bg-neutral-50 sm:grid-cols-[14rem_1fr_16rem] sm:items-center">
                  <span className="font-medium">{t(s.segment ? segmentInfo(s.segment).label : "Kind not known")} <span className="font-normal text-neutral-600">{s.all}</span></span>
                  <span role="img" aria-label={t("Became leads: {a}, later: {b}, not called: {c}", { a: s.leads, b: s.later, c: s.fresh })} className="flex h-2 overflow-hidden rounded-full bg-neutral-200"><span className="bg-neutral-900" style={{ width: share(s.leads, s.all) }} /><span className="bg-neutral-500" style={{ width: share(s.later, s.all) }} /></span>
                  <span className="text-neutral-600 sm:text-end">{lang === "ar" ? t("Became leads: {a}, later: {b}, not called: {c}", { a: s.leads, b: s.later, c: s.fresh }) : `${s.leads} ${s.leads === 1 ? "lead" : "leads"}, ${s.later} later, ${s.fresh} not called`}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Section></div>
      )}

      <Section title={list.total === 1 ? t("One person") : t("{n} people", { n: qty(list.total) })}>
        <form className="grid gap-3 border-b border-neutral-100 p-5 text-sm sm:grid-cols-[1fr_auto_auto_auto]">
          <Input name="q" defaultValue={f.q} aria-label={t("Search")} placeholder={t("Name, company, phone or area")} />
          <Select name="segment" defaultValue={f.segment ?? ""} aria-label={t("Kind of customer")}><option value="">{t("Every kind")}</option>{SEGMENT_KEYS.map((k) => <option key={k} value={k}>{t(SEGMENTS[k].label)}</option>)}<option value="none">{t("Not known")}</option></Select>
          <Select name="status" defaultValue={f.status ?? ""} aria-label={t("How far")}><option value="">{t("Any status")}</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</Select>
          <button className="press rounded-full bg-neutral-900 px-5 py-2 font-medium text-white">{t("Find")}</button>
        </form>
        {list.rows.length === 0 && <Empty>{t(all.all ? "Nobody matches." : runs ? "Nobody yet. Bring in your first list above." : "Your manager hasn't given you a list yet. You can add people you meet.")}</Empty>}
        <ul className="divide-y divide-neutral-100">
          {list.rows.map((c) => (
            <li key={c.id} className="p-5 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-medium"><bdi>{c.name}</bdi> <Tag tone={c.status === "lead" ? "solid" : c.status === "no" ? "red" : "outline"}>{t(STATUS[c.status])}</Tag>{c.agreed && <Tag>{t("Agreed to contact")}</Tag>}</p>
                  <p className="mt-0.5 text-neutral-600">{line([c.company, c.segment && t(segmentInfo(c.segment).label), c.community, t(SOURCES[c.source as Source])])}</p>
                  {c.status !== "no" && <p className="mt-0.5 text-neutral-600">{line([c.phone, c.email])}</p>}
                  {c.note && <p className="mt-0.5" dir="auto">{c.note}</p>}
                </div>
                <p className="text-neutral-600 sm:text-end">{runs && <span className="block font-medium text-neutral-900">{c.owner ? <bdi>{c.owner}</bdi> : t("Nobody yet")}</span>}{c.lastAt ? t("Last try {ago}", { ago: ago(c.lastAt) }) : t("Not called")}{c.nextOn && c.status !== "lead" && <span className="block">{t("Again on {day}", { day: day(c.nextOn) })}</span>}{c.leadId && <Link className="block font-medium underline underline-offset-4" href={`/leads/${c.leadId}`}>{t("Open the lead")}</Link>}</p>
              </div>
              {runs && (
                <details className="mt-2">
                  <summary className="text-neutral-700">{t("Change")}</summary>
                  <ActionForm action={changeContact} hidden={{ id: c.id }} className="mt-3" buttons={[{ label: "Save", intent: "save", variant: "secondary" }, ...(c.status === "no" ? [] : [{ label: "Don't contact again", intent: "no", variant: "ghost" as const }]), { label: "Remove", intent: "remove", variant: "danger", confirm: t("Remove {name} and their call history?", { name: c.name }) }]}>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label={t("Who calls")}><Select name="ownerId" defaultValue={c.ownerId ?? ""}><option value="">{t("Nobody")}</option>{team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
                      <Field label={t("Kind of customer")}><Select name="segment" defaultValue={c.segment ?? ""}>{kinds}</Select></Field>
                    </div>
                  </ActionForm>
                </details>
              )}
            </li>
          ))}
        </ul>
        {list.pages > 1 && <nav aria-label={t("Pages")} className="flex items-center justify-between border-t border-neutral-100 p-5 text-sm"><Link aria-disabled={list.page === 1} className={cx("font-medium underline underline-offset-4", list.page === 1 && "invisible")} href={`${link({})}${link({}).includes("?") ? "&" : "?"}page=${list.page - 1}`}>{t("Before")}</Link><span className="text-neutral-600">{t("{n} of {m}", { n: list.page, m: list.pages })}</span><Link className={cx("font-medium underline underline-offset-4", list.page >= list.pages && "invisible")} href={`${link({})}${link({}).includes("?") ? "&" : "?"}page=${list.page + 1}`}>{t("Next")}</Link></nav>}
      </Section>
    </div>
  );
}
