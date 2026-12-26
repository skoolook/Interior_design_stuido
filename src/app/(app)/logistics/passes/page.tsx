import type { Metadata } from "next";
import Link from "next/link";
import { addPass } from "@/app/actions/moves";
import { requirePermission } from "@/lib/auth";
import { GATES, PASS_SAYS, type PassStatus } from "@/lib/gate";
import { passesOf, type PassView } from "@/lib/move-service";
import { papersPage } from "@/lib/pass-service";
import { dayText, plural, today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Empty, Section } from "../../procurement/parts";
import { ItemsField, WhoFields } from "../fields";

export const metadata: Metadata = { title: "Gate passes" };
const TONE: Record<PassStatus, "quiet" | "amber" | "red" | "solid" | "outline"> = { draft: "amber", sent: "outline", approved: "solid", used: "quiet", cancelled: "quiet" };

export default async function PassesPage() {
  const ctx = await requirePermission("view_procurement");
  const actor = actorOf(ctx);
  const manage = can(ctx.role, "manage_procurement");
  const all = await passesOf(actor);
  const D = today();
  const open = all.filter((p) => p.day >= D && p.status !== "cancelled" && p.status !== "used");
  const past = all.filter((p) => !open.includes(p) && p.day <= D).reverse().slice(0, 20);
  const gone = all.filter((p) => p.status === "cancelled" && p.day >= D);
  const gates = manage ? (await papersPage(actor)).gates.filter((g) => g.g?.on) : [];
  return (
    <>
      <PageHeader title="Gate passes" description="Filled in from your orders and trips, with the papers attached." />
      {gone.some((p) => p.note) && <Card className="mb-6 border-red-200"><p className="font-medium text-red-700">Tell the gate</p><ul className="mt-2 space-y-1 text-sm">{gone.filter((p) => p.note).map((p) => <li key={p.id}><Link className="link" href={`/logistics/passes/${p.id}`}>{p.number}</Link> {p.job}, {dayText(p.day)}: {p.note}</li>)}</ul></Card>}
      {open.length ? <ul className="mb-8 grid gap-4 *:min-w-0 md:grid-cols-2">{open.map((p) => <Pass key={p.id} p={p} manage={manage} />)}</ul> : <Card className="mb-6"><Empty>No passes are needed. For a job behind a gate, one is filled in for each delivery and return.</Empty></Card>}
      {manage && gates.length > 0 && (
        <Section title="Tools, waste or something else">
          <div className="p-5">
            <ActionForm action={addPass} buttons={[{ label: "Fill in the pass" }]}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Job"><Select name="leadId">{gates.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</Select></Field>
                <Field label="Which way"><Select name="direction"><option value="in">In</option><option value="out">Out</option></Select></Field>
                <Field label="What it is for"><Input name="reason" required maxLength={200} placeholder="Tools for the tiling team" /></Field>
                <Field label="Day"><Input name="day" type="date" min={D} required /></Field>
                <Field label="Comes out again on" hint="For tools. The pass out is then made with the same list."><Input name="backOn" type="date" min={D} /></Field>
              </div>
              <ItemsField label="What goes through the gate" />
              <WhoFields />
            </ActionForm>
          </div>
        </Section>
      )}
      {past.length > 0 && <Section title="Earlier"><ul className="divide-y divide-neutral-100 text-sm">{past.map((p) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"><span>{manage ? <Link className="link" href={`/logistics/passes/${p.id}`}>{p.number}</Link> : p.number} {p.job}, {p.direction} on {dayText(p.day)}</span><Tag tone="quiet">{PASS_SAYS[p.status]}</Tag></li>)}</ul></Section>}
    </>
  );
}

function Pass({ p, manage }: { p: PassView; manage: boolean }) {
  const inside = (
    <>
      <span className="flex items-start justify-between gap-3">
        <span className="flex items-center gap-3"><Gate way={p.direction} /><span><span className="block text-lg font-semibold tracking-tight">{p.direction === "in" ? "In" : "Out"} on {dayText(p.day)}</span><span className="block text-sm text-neutral-600">{p.job}</span></span></span>
        <Tag tone={TONE[p.status]}>{PASS_SAYS[p.status]}</Tag>
      </span>
      <span className="mt-4 block text-sm text-neutral-600">{p.number}. {plural(p.items.length, "thing")}: {p.items.slice(0, 3).map((i) => i.name).join(", ")}{p.items.length > 3 && " and more"}</span>
      <span className="mt-1 block text-sm text-neutral-600">{p.gate.host ?? GATES[p.gate.kind].label}</span>
      <span className="mt-3 block text-sm">{p.status === "approved" ? <>Pass number {p.ref ?? "not entered"}</> : p.missing.length && p.status === "draft" ? <span className="text-amber-800">Needs {p.missing.join(", ")}</span> : p.status === "draft" ? <>Ready to send, best by {dayText(p.askBy < today() ? today() : p.askBy)}</> : "Waiting for the gate's answer"}</span>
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
