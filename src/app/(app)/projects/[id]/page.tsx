import type { Metadata } from "next";
import { billToOf } from "@/lib/billing-service";
import Link from "next/link";
import { notFound } from "next/navigation";
import { reportStep, saveStep, startPlan } from "@/app/actions/studio";
import { requireStudio } from "@/lib/auth";
import { managesMoney, paymentsOf } from "@/lib/client-money";
import { aed } from "@/lib/leads";
import { today } from "@/lib/procurement";
import { getEvents } from "@/lib/procurement-data";
import { approvalHealth } from "@/lib/approvals";
import { listApprovals } from "@/lib/design-service";
import { actorOf } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { listJobs, listQuotes, listTasks, team } from "@/lib/studio-data";
import { readDone } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { ActionForm } from "@/components/action-form";
import { Material } from "@/components/material";
import { Card, Field, Input } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Empty, EventLog, Section, linkClass } from "../../procurement/parts";
import { TaskForm } from "../../tasks/form";
import { TaskList } from "../../tasks/list";
import { HealthTag, ProgressBar, Timeline } from "../parts";
import { Payments } from "../payments";

export const metadata: Metadata = { title: "Project" };

export default async function ProjectPage({ params }: PageProps<"/projects/[id]">) {
  const [ctx, say] = await Promise.all([requireStudio(), tongue()]), { t, day, around, ago, list, back } = say;
  const [job] = await listJobs(ctx, (await params).id);
  if (!job) notFound();
  const plan = can(ctx.role, "manage_procurement");
  const report = can(ctx.role, "receive_goods");
  const costs = can(ctx.role, "view_costs");
  const [permits, events, tasks, people, quotes] = await Promise.all([listApprovals(actorOf(ctx), job.id), getEvents(job.id, 20), listTasks(ctx, { leadId: job.id }), team(ctx.studio.id), listQuotes(ctx, { leadId: job.id })]);
  const [payments, bill] = await Promise.all([paymentsOf(ctx, job.id), managesMoney(ctx) ? billToOf(ctx.studio.id, job.id) : null]);
  const now = today();
  const permit = approvalHealth(permits, now);
  const { health, steps } = job;
  const accepted = quotes.filter((q) => q.status === "accepted");

  const stepFields = (s?: (typeof steps)[number]) => (
    <div className="grid gap-4 sm:grid-cols-[1fr_auto_auto]">
      <Field label={t("Step")}><Input name="name" required defaultValue={s?.name} /></Field>
      <Field label={t("Starts")}><Input name="startOn" type="date" required defaultValue={s?.startOn ?? health?.endOn} /></Field>
      <Field label={t("Ends")}><Input name="dueOn" type="date" required defaultValue={s?.dueOn ?? health?.endOn} /></Field>
    </div>
  );

  return (
    <div {...around}>
      <Link href="/projects" className="text-sm text-neutral-600 hover:text-neutral-900">{back} {t("Projects")}</Link>
      <Material id={job.id} className="mt-3 h-24 rounded-3xl sm:h-36" />
      <div className="mb-6 mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl"><bdi>{job.title}</bdi></h1>
          <p className="mt-2 text-neutral-600">
            {list([job.client, job.owner && t("sold by {who}", { who: job.owner }), costs || !can(ctx.role, "view_procurement") ? job.wonValueAed && aed(job.wonValueAed) : null])}
          </p>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <Link className={linkClass} href={`/projects/${job.id}/site`}>{t("Site work")}</Link>
          <Link className={linkClass} href={`/projects/${job.id}/safety`}>{t("Safety papers")}</Link>
          <Link className={linkClass} href={`/projects/${job.id}/time`}>{t("Time and retention")}</Link>
          <Link className={linkClass} href={`/design/${job.id}`}>{t("Approvals and files")}</Link>
          {(can(ctx.role, "manage_procurement") || can(ctx.role, "receive_goods")) && <Link className={linkClass} href="/logistics/passes">{t("Gate passes")}</Link>}
          {can(ctx.role, "view_procurement") && <Link className={linkClass} href={`/procurement/projects/${job.id}`}>{t("Purchasing")}</Link>}
          {accepted.map((q) => <Link key={q.id} className={linkClass} href={`/quotes/${q.id}`}>{q.number}</Link>)}
        </div>
      </div>

      {(permit.toStart > 0 || permit.expired > 0) && (
        <Link href={`/design/${job.id}`} className="press mb-6 block rounded-2xl bg-amber-50 px-5 py-4 text-sm text-amber-950">
          <strong>{permit.expired ? t(permit.expired === 1 ? "{n} approval has run out." : "{n} approvals have run out.", { n: permit.expired }) : t(permit.toStart === 1 ? "{n} approval is still open for starting work." : "{n} approvals are still open for starting work.", { n: permit.toStart })}</strong> {permits.filter((a) => a.stage === "start" && !["approved", "not_needed"].includes(a.status)).slice(0, 3).map((a) => t(a.name)).join(say.lang === "ar" ? "، " : ", ")}
        </Link>
      )}

      {!health ? (
        <Card className="mb-6 text-center">
          <h2 className="text-xl font-semibold tracking-tight">{t("No site programme yet")}</h2>
          <p className="mx-auto mt-2 max-w-md text-neutral-600">{t("Start from the usual seven steps of a fit-out, spread over the weeks the client asked for. You can change every date.")}</p>
          {plan && <div className="mt-5 inline-block"><ActionForm action={startPlan} hidden={{ leadId: job.id }} buttons={[{ label: "Make the programme" }]} /></div>}
        </Card>
      ) : (
        <>
          <Card className="mb-6">
            <div className="mb-3 flex items-end justify-between">
              <p><span className="text-5xl font-semibold tracking-tight tabular-nums">{health.progress}%</span> <span className="text-neutral-600">{t("done, {n}% planned", { n: health.planned })}</span></p>
              <span className="shrink-0"><HealthTag health={health} t={t} /></span>
            </div>
            <ProgressBar health={health} t={t} />
          </Card>
          <Section title={t("Timeline")}><Timeline steps={steps} health={health} today={now} say={say} /></Section>
          <Section title={t("Steps")} aside={<span className="text-sm text-neutral-600">{report ? t("Update from site in a few seconds") : t("Live from site")}</span>}>
            <ul className="divide-y divide-neutral-100">
              {steps.map((s) => (
                <li key={s.id} className="p-5 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium"><bdi>{t(s.name)}</bdi></p>
                    <span className="flex items-center gap-2 tabular-nums text-neutral-600">
                      {s.progress < 100 && s.dueOn < now && <Tag tone="red">{t("Late")}</Tag>}
                      {s.progress === 100 ? <Tag tone="solid">{t("Done")}</Tag> : `${s.progress}%`}
                    </span>
                  </div>
                  <p className="text-neutral-600">{t("{day} to {to}", { day: day(s.startOn), to: day(s.dueOn) })}</p>
                  {s.blocker && <p className="mt-1 text-red-700">{t("Held up: {why}", { why: s.blocker })}</p>}
                  {(report || plan) && (
                    <details className="mt-2">
                      <summary className="text-neutral-700">{t("Update")}</summary>
                      <div className="mt-3 space-y-5">
                        {report && (
                          <ActionForm action={reportStep} hidden={{ id: s.id }} buttons={[{ label: "Save progress" }]}>
                            <Field label={t("How much is done?")}>
                              <input type="range" name="progress" min={0} max={100} step={10} defaultValue={s.progress} list="tenths" className="h-10 w-full accent-neutral-900" />
                            </Field>
                            <Field label={t("Anything holding it up?")} hint={t("Your project manager and the owner are told right away. Clear it once solved.")}><Input name="blocker" defaultValue={s.blocker ?? ""} /></Field>
                          </ActionForm>
                        )}
                        {plan && (
                          <ActionForm action={saveStep} hidden={{ id: s.id, leadId: job.id }} buttons={[{ label: "Save dates", intent: "save", variant: "secondary" }, { label: "Remove step", intent: "delete", variant: "danger", confirm: t("Remove “{what}”?", { what: s.name }) }]}>
                            {stepFields(s)}
                          </ActionForm>
                        )}
                      </div>
                    </details>
                  )}
                </li>
              ))}
            </ul>
            <datalist id="tenths">{[0, 25, 50, 75, 100].map((n) => <option key={n} value={n} />)}</datalist>
            {plan && (
              <details className="border-t border-neutral-200 p-5">
                <summary className="text-sm font-semibold">{t("Add a step")}</summary>
                <ActionForm action={saveStep} hidden={{ leadId: job.id }} buttons={[{ label: "Add step", intent: "save" }]} className="mt-4" resetOnOk>{stepFields()}</ActionForm>
              </details>
            )}
          </Section>
        </>
      )}

      {payments && <Payments say={say} leadId={job.id} bill={bill} {...payments} handedOver={!!job.handedOverAt} manage={managesMoney(ctx)} vatPct={ctx.studio.trn ? 5 : 0} />}

      <Section title={t("Tasks")}>
        <TaskList rows={tasks} me={ctx.user.id} say={say} empty={t("No tasks on this job.")} />
        <details className="border-t border-neutral-200 p-5">
          <summary className="text-sm font-semibold">{t("Assign a task")}</summary>
          <div className="mt-4"><TaskForm say={say} people={people} me={ctx.user.id} leadId={job.id} /></div>
        </details>
      </Section>
      {costs && <Section title={t("Latest")}>{events.length ? <EventLog events={events.map((e) => ({ ...e, body: readDone(say, e.body) }))} ago={ago} none={t("Nothing yet.")} /> : <Empty>{t("Nothing yet.")}</Empty>}</Section>}
    </div>
  );
}
