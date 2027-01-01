import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { departments, type DeptRow } from "@/lib/department-service";
import { plural } from "@/lib/procurement";
import { onTimePct, type Pending } from "@/lib/depts";
import { readMore, readable } from "@/lib/made";
import { ROLE_LABELS } from "@/lib/roles";
import type { Tongue } from "@/lib/say";
import { tongue } from "@/lib/tongue";
import { runAll, saveDepartment } from "@/app/actions/work";
import { ActionForm } from "@/components/action-form";
import { DeskScene } from "@/components/desk-scene";
import { PageHeader, Select } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { DaysTrail, HealthPill } from "./parts";
import { longer } from "@/components/long";

export const metadata: Metadata = { title: "Departments" };
const SHOWN = 5;
type Cutter = ReturnType<typeof longer>;

export default async function DepartmentsPage({ searchParams }: PageProps<"/team/departments">) {
  const ctx = await requirePermission("manage_team");
  const { rows, yours } = await departments(ctx);
  const speaks = await tongue(), { t, around } = speaks;
  const cut = longer(await searchParams, t);
  const on = rows.filter((r) => r.auto).length;
  return (
    <div {...around}>
      <PageHeader title={t("Departments")} description={t("What waits in each, whether it moves, and who does it.")} />
      <section aria-labelledby="run" className="mb-6 flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-[2rem] border border-black/5 bg-white p-6 shadow-card sm:p-8">
        <div className="min-w-0 flex-1 basis-72">
          <h2 id="run" className="text-xl font-semibold tracking-tight">{on === rows.length ? t("Fitwise runs the routine everywhere") : on ? readable(speaks, `Fitwise runs the routine in ${on} of ${rows.length} departments`) : t("Let Fitwise run the routine")}</h2>
          <p className="mt-1 text-neutral-600">{t("It shares out leads and late tasks, and prepares designs, price requests and site programmes. Money, and anything a client sees, still waits for a yes.")}</p>
        </div>
        <ActionForm action={runAll} buttons={on === rows.length ? [{ label: "Wait for a yes again", intent: "off", variant: "secondary" }] : [{ label: "Run every department", intent: "on" }]} />
      </section>
      {yours.length > 0 && <Block title={t("Waiting for a manager")} count={yours.length}><Lines list={yours} speaks={speaks} cut={cut} name="yours" /></Block>}
      {rows.map((r) => <Dept key={r.key} r={r} speaks={speaks} cut={cut} />)}
    </div>
  );
}

function Block({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section className="mb-6 overflow-hidden rounded-[2rem] border border-black/5 bg-white shadow-card">
      <div className="flex items-baseline justify-between gap-4 px-6 pb-2 pt-6 sm:px-8"><h2 className="text-lg font-semibold tracking-tight">{title}</h2><span className="text-sm tabular-nums text-neutral-600">{count}</span></div>
      {children}
    </section>
  );
}

function Lines({ list, speaks, cut, name }: { list: Pending[]; speaks: Tongue; cut: Cutter; name: string }) {
  const { t } = speaks, rest = cut(name, list.slice(SHOWN), { text: (p) => `${p.title} ${p.detail} ${p.who ?? ""}`, box: "border-t border-neutral-100 px-6 py-4 sm:px-8" });
  if (!list.length) return <p className="px-6 pb-6 text-neutral-600 sm:px-8">{t("Nothing is waiting.")}</p>;
  const row = (p: Pending) => (
    <li key={p.key}>
      <Link href={p.href} className="flex items-center justify-between gap-4 px-6 py-3.5 transition-colors hover:bg-neutral-50 sm:px-8">
        <span className="min-w-0"><span className="block font-medium"><bdi>{readMore(speaks, p.title)}</bdi></span><span className="block text-neutral-600"><bdi>{readMore(speaks, p.detail)}</bdi></span></span>
        <span className="flex shrink-0 flex-col items-end gap-1 text-neutral-600 sm:flex-row sm:items-center sm:gap-3">{p.late && <Tag tone="red">{t("Late")}</Tag>}{p.who && <bdi>{readable(speaks, p.who)}</bdi>}</span>
      </Link>
    </li>
  );
  return (
    <>
      <ul className="divide-y divide-neutral-100 text-sm">{list.slice(0, SHOWN).map(row)}</ul>
      {list.length > SHOWN && (
        <details open={rest.on} className="border-t border-neutral-100 text-sm">
          <summary className="px-6 py-4 font-medium sm:px-8">{t("{n} more", { n: list.length - SHOWN })}</summary>
          {rest.find}
          <ul className="divide-y divide-neutral-100 border-t border-neutral-100">{rest.rows.map(row)}</ul>
          {rest.more}
        </details>
      )}
    </>
  );
}

function Dept({ r, speaks, cut }: { r: DeptRow; speaks: Tongue; cut: Cutter }) {
  const { t } = speaks;
  const pct = onTimePct(r);
  const ran = r.runs.filter((x) => !x.problem);
  return (
    <section id={r.key} aria-labelledby={`${r.key}-name`} className="mb-6 scroll-mt-6 overflow-hidden rounded-[2rem] border border-black/5 bg-white shadow-card">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-5 p-6 sm:p-8">
        <DeskScene open={r.open} late={r.late} lit={(r.days.at(-1)?.count ?? 0) > 0} auto={r.auto} className="w-32 shrink-0" />
        <div className="min-w-0 flex-1 basis-56">
          <h2 id={`${r.key}-name`} className="text-2xl font-semibold tracking-tight">{t(r.label)}</h2>
          <p className="text-neutral-600">{t(r.what)}</p>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm"><HealthPill health={r.health} t={t} /><span className="text-neutral-600">{readable(speaks, r.health.why)}</span></p>
        </div>
        <dl className="flex flex-wrap items-start gap-x-8 gap-y-4">
          <Fact label={t("Waiting")} value={String(r.open)} />
          <Fact label={t("Done on time")} value={pct == null ? "—" : `${pct}%`} hint={pct == null ? t("Too few finished yet") : t("Of {n} in 30 days", { n: r.dated })} />
          <div><dt className="text-sm text-neutral-600">{t("Done each day")}</dt><dd className="mt-1"><DaysTrail days={r.days} className="h-10" speaks={speaks} /><span className="mt-1 block text-xs text-neutral-600">{t("{n} in 7 days, {m} before", { n: r.now, m: r.before })}</span></dd></div>
        </dl>
      </div>
      <div className="border-t border-neutral-100"><Lines list={r.list} speaks={speaks} cut={cut} name={r.key} /></div>
      <div className="grid gap-8 border-t border-neutral-200 bg-neutral-50 p-6 sm:p-8 lg:grid-cols-2">
        <div>
          <h3 className="font-semibold">{t("Who does this work")}</h3>
          <ul className="mb-4 mt-2 space-y-1 text-sm">
            {r.closed && <li>{r.coverName ? t("{who} does it now", { who: r.coverName }) : t("Shared by whoever has room")}</li>}
            {r.staff.map((p) => <li key={p.id} className="flex justify-between gap-4"><span><bdi>{p.name}</bdi> <span className="text-neutral-600">{t(ROLE_LABELS[p.role])}</span></span><span className="tabular-nums text-neutral-600">{t("{n} open", { n: p.open })}</span></li>)}
            {!r.staff.length && !r.closed && <li className="text-neutral-600">{t("Nobody has this job yet, so it goes to a manager.")}</li>}
          </ul>
          <ActionForm key={`${r.closed}-${r.coverId}-${r.auto}`} action={saveDepartment} hidden={{ dept: r.key, ...(!r.closable && { who: "team" }) }} buttons={[{ label: "Save" }]}>
            {r.closable ? (
              <label className="block text-sm"><span className="mb-1 block font-medium">{t("Give the work to")}</span>
                <Select name="who" defaultValue={r.closed ? (r.coverId ?? "share") : "team"}>
                  <option value="team">{t("Its own people")}</option>
                  {r.could.length > 0 && <option value="share">{t("Close it: share among whoever has room")}</option>}
                  {r.could.map((p) => <option key={p.id} value={p.id}>{t("Close it: {who}, {role}", { who: p.name, role: speaks.lang === "ar" ? t(ROLE_LABELS[p.role]) : ROLE_LABELS[p.role].toLowerCase() })}</option>)}
                </Select>
                <span className="mt-1 block text-neutral-600">{t("Closing it also hands over what is open now. Its people stay in your team.")}</span>
              </label>
            ) : <p className="text-sm text-neutral-600">{t("Sales can't be closed: every lead needs someone who sells.")}</p>}
            <label className="flex cursor-pointer items-start gap-3 text-sm">
              <input type="checkbox" name="auto" defaultChecked={r.auto} className="mt-0.5 h-5 w-5 shrink-0 accent-neutral-900" />
              <span><span className="block font-medium">{t("Fitwise does the routine steps by itself")}</span><span className="text-neutral-600">{readable(speaks, `${r.routine.join(". ")}. Money, and anything a client sees, still waits for a yes.`)}</span></span>
            </label>
          </ActionForm>
        </div>
        <div>
          <h3 className="font-semibold">{t("Done by Fitwise")}</h3>
          {ran.length ? (
            <>
              <p className="mt-1 text-sm text-neutral-600">{readable(speaks, `${plural(ran.length, "step")} in 30 days`)}</p>
              <ul className="mt-3 space-y-2 text-sm">{ran.slice(0, 6).map((x) => <li key={x.id}><Link href={x.href} className="underline-offset-4 hover:underline"><bdi>{readMore(speaks, x.say)}</bdi></Link> <span className="text-neutral-600">{speaks.ago(x.createdAt)}</span></li>)}</ul>
            </>
          ) : <p className="mt-2 text-sm text-neutral-600">{r.auto ? t("Nothing yet. It looks every ten minutes.") : t("Nothing. The routine steps wait for a yes on the first page.")}</p>}
        </div>
      </div>
    </section>
  );
}

function Fact({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return <div><dt className="text-sm text-neutral-600">{label}</dt><dd><span className="block text-3xl font-semibold tracking-tight tabular-nums">{value}</span>{hint && <span className="text-xs text-neutral-600">{hint}</span>}</dd></div>;
}
