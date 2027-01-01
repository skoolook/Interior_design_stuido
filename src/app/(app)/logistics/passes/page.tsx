import type { Metadata } from "next";
import Link from "next/link";
import { addPass } from "@/app/actions/moves";
import { requirePermission } from "@/lib/auth";
import { GATES, PASS_SAYS, type PassStatus } from "@/lib/gate";
import { passesOf, type PassView } from "@/lib/move-service";
import { papersPage } from "@/lib/pass-service";
import type { Tongue } from "@/lib/say";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Empty, Section } from "../../procurement/parts";
import { ItemsField, WhoFields } from "../fields";
import { longer } from "@/components/long";

export const metadata: Metadata = { title: "Gate passes" };
const TONE: Record<PassStatus, "quiet" | "amber" | "red" | "solid" | "outline"> = { draft: "amber", sent: "outline", approved: "solid", used: "quiet", cancelled: "quiet" };

export default async function PassesPage({ searchParams }: PageProps<"/logistics/passes">) {
  const ctx = await requirePermission("view_procurement");
  const actor = actorOf(ctx);
  const speaks = await tongue(), { t, day, around } = speaks;
  const manage = can(ctx.role, "manage_procurement");
  const all = await passesOf(actor);
  const D = today();
  const open = all.filter((p) => p.day >= D && p.status !== "cancelled" && p.status !== "used");
  const past = all.filter((p) => !open.includes(p) && p.day <= D).reverse();
  const cut = longer(await searchParams, t), text = (p: (typeof all)[number]) => [p.number, p.job, p.driverName, p.plate, ...p.items.map((i) => i.name)].join(" "), need = cut("open", open, { step: 20, text, box: "mb-6" }), old = cut("past", past, { step: 20, text });
  const gone = all.filter((p) => p.status === "cancelled" && p.day >= D);
  const gates = manage ? (await papersPage(actor)).gates.filter((g) => g.g?.on) : [];
  return (
    <div {...around}>
      <PageHeader title={t("Gate passes")} description={t("Filled in from your orders and trips, with the papers attached.")} />
      {gone.some((p) => p.note) && <Card className="mb-6 border-red-200"><p className="font-medium text-red-700">{t("Tell the gate")}</p><ul className="mt-2 space-y-1 text-sm">{gone.filter((p) => p.note).map((p) => <li key={p.id}><Link className="link" href={`/logistics/passes/${p.id}`}>{p.number}</Link> <bdi>{p.job}</bdi>, {day(p.day)}: <bdi>{readable(speaks, p.note)}</bdi></li>)}</ul></Card>}
      {open.length ? <>{need.find}<ul className="mb-8 grid gap-4 *:min-w-0 md:grid-cols-2">{need.rows.map((p) => <Pass key={p.id} p={p} manage={manage} speaks={speaks} />)}</ul>{need.more}</> : <Card className="mb-6"><Empty>{t("No passes are needed. For a job behind a gate, one is filled in for each delivery and return.")}</Empty></Card>}
      {manage && gates.length > 0 && (
        <Section title={t("Tools, waste or something else")}>
          <div className="p-5">
            <ActionForm action={addPass} buttons={[{ label: "Fill in the pass" }]}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("Job")}><Select name="leadId">{gates.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</Select></Field>
                <Field label={t("Which way")}><Select name="direction"><option value="in">{t("In")}</option><option value="out">{t("Out")}</option></Select></Field>
                <Field label={t("What it is for")}><Input name="reason" required maxLength={200} placeholder={t("Tools for the tiling team")} /></Field>
                <Field label={t("Day")}><Input name="day" type="date" min={D} required /></Field>
                <Field label={t("Comes out again on")} hint={t("For tools. The pass out is then made with the same list.")}><Input name="backOn" type="date" min={D} /></Field>
              </div>
              <ItemsField label={t("What goes through the gate")} t={t} />
              <WhoFields t={t} />
            </ActionForm>
          </div>
        </Section>
      )}
      {past.length > 0 && <Section title={t("Earlier")}>{old.find}<ul className="divide-y divide-neutral-100 text-sm">{old.rows.map((p) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"><span>{manage ? <Link className="link" href={`/logistics/passes/${p.id}`}>{p.number}</Link> : p.number} <bdi>{p.job}</bdi>, {t(p.direction === "in" ? "In on {day}" : "Out on {day}", { day: day(p.day) })}</span><Tag tone="quiet">{t(PASS_SAYS[p.status])}</Tag></li>)}</ul>{old.more}</Section>}
    </div>
  );
}

function Pass({ p, manage, speaks }: { p: PassView; manage: boolean; speaks: Tongue }) {
  const { t, day, lang } = speaks, and = lang === "ar" ? "، " : ", ";
  const inside = (
    <>
      <span className="flex items-start justify-between gap-3">
        <span className="flex items-center gap-3"><Gate way={p.direction} /><span><span className="block text-lg font-semibold tracking-tight">{t(p.direction === "in" ? "In on {day}" : "Out on {day}", { day: day(p.day) })}</span><span className="block text-sm text-neutral-600"><bdi>{p.job}</bdi></span></span></span>
        <span className="shrink-0 whitespace-nowrap"><Tag tone={TONE[p.status]}>{t(PASS_SAYS[p.status])}</Tag></span>
      </span>
      <span className="mt-4 block text-sm text-neutral-600"><bdi>{p.number}</bdi>. {t(p.items.length === 1 ? "{n} thing" : "{n} things", { n: p.items.length })}. <bdi>{p.items.slice(0, 3).map((i) => i.name).join(", ")}</bdi>{p.items.length > 3 && ` ${t("and more")}`}</span>
      <span className="mt-1 block text-sm text-neutral-600">{p.gate.host ? <bdi>{p.gate.host}</bdi> : t(GATES[p.gate.kind].label)}</span>
      <span className="mt-3 block text-sm">{p.status === "approved" ? p.ref ? t("Pass number {number}", { number: p.ref }) : t("Pass number not entered") : p.missing.length && p.status === "draft" ? <span className="text-amber-800">{t("Still needed:")} {p.missing.map((x) => readable(speaks, x)).join(and)}</span> : p.status === "draft" ? t("Ready to send, best by {day}", { day: day(p.askBy < today() ? today() : p.askBy) }) : t("Waiting for the gate's answer")}</span>
    </>
  );
  const box = "lift block h-full rounded-3xl border border-black/5 bg-white p-5 shadow-card sm:p-6";
  return <li>{manage ? <Link href={`/logistics/passes/${p.id}`} className={box}>{inside}</Link> : <div className={box}>{inside}</div>}</li>;
}
function Gate({ way }: { way: "in" | "out" }) {
  return (
    <svg viewBox="0 0 48 48" className="size-12 shrink-0" aria-hidden>
      <rect width="48" height="48" rx="14" fill={way === "in" ? "var(--cash-in)" : "var(--cash-out)"} />
      <path d="M10 38V16M38 38V16M8 38h32" stroke="#fff" strokeWidth="2.500" strokeLinecap="round" /><path d="M10 18l22-7" stroke="#fff" strokeWidth="2.500" strokeLinecap="round" />
      <path d={way === "in" ? "M24 21v11m0 0l-4.500-4.500M24 32l4.500-4.500" : "M24 32V21m0 0l-4.500 4.500M24 21l4.500 4.500"} stroke="#fff" strokeWidth="2.500" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}
