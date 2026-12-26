import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addDelay, delayAction, saveRetention, saveTime, sendAccount } from "@/app/actions/terms";
import { requireStudio } from "@/lib/auth";
import { accountOf } from "@/lib/closing-service";
import { priceNow } from "@/lib/site-service";
import { managesMoney } from "@/lib/client-money";
import { dayText, money, plural, today } from "@/lib/procurement";
import { can } from "@/lib/roles";
import { listJobs } from "@/lib/studio-data";
import { CAUSES, CAUSE_KEYS, DELAY_SAYS, daysLost, exposure } from "@/lib/terms";
import { termsOf, type DelayRow } from "@/lib/terms-service";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Select } from "@/components/ui";
import { Tag } from "../../../leads/badges";
import { Empty, Section, Stat } from "../../../procurement/parts";

export const metadata: Metadata = { title: "Time and retention" };

export default async function TimePage({ params }: PageProps<"/projects/[id]/time">) {
  const ctx = await requireStudio();
  const [job] = await listJobs(ctx, (await params).id);
  if (!job || ctx.role === "partner") notFound();
  const { terms, delays, payments } = await termsOf(job.id);
  const [account, price] = managesMoney(ctx) ? await Promise.all([accountOf(job.id), priceNow(job)]) : [null, null];
  const now = today();
  const run = can(ctx.role, "manage_procurement");
  const write = can(ctx.role, "receive_goods");
  const pays = managesMoney(ctx);
  // What a late finish costs is between the people who run the job and the owner.
  const risk = run || pays;
  const claims = delays.filter((d) => !d.ours && d.status !== "dropped");
  const open = claims.filter((d) => d.status === "noted");
  const agreed = delays.filter((d) => d.status === "agreed").reduce((n, d) => n + (d.days ?? 0), 0);
  const lost = daysLost(claims, now);
  const next = open.map((d) => d.noticeBy).sort()[0];
  const out = job.health && !job.over ? exposure(terms, job.health.endOn, job.health.daysLate, (job.wonValueAed ?? 0) * 100) : null;
  const kept = payments.filter((p) => p.hold);

  const fields = (d?: DelayRow) => (
    <>
      <Field label="What was it down to?">
        <Select name="cause" required defaultValue={d?.cause ?? ""}>
          <option value="" disabled>Choose</option>
          <optgroup label="Not down to us">{CAUSE_KEYS.filter((k) => !CAUSES[k].ours).map((k) => <option key={k} value={k}>{CAUSES[k].label}</option>)}</optgroup>
          <optgroup label="Down to us. The client never sees these">{CAUSE_KEYS.filter((k) => CAUSES[k].ours).map((k) => <option key={k} value={k}>{CAUSES[k].label}</option>)}</optgroup>
        </Select>
      </Field>
      <Field label="What happened" hint="Plain facts. The client reads these words if you send a notice."><Input name="what" required maxLength={500} defaultValue={d?.what} placeholder="For example: the building gave no access to the service lift" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First day"><Input name="startedOn" type="date" required max={now} defaultValue={d?.startedOn ?? now} /></Field>
        <Field label="Last day" hint="Empty while it is still going on"><Input name="endedOn" type="date" max={now} defaultValue={d?.endedOn ?? ""} /></Field>
      </div>
    </>
  );

  return (
    <>
      <Link href={`/projects/${job.id}`} className="text-sm text-neutral-600 hover:text-neutral-900">← {job.title}</Link>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight md:text-4xl">Time and retention</h1>
      <p className="mb-6 mt-2 max-w-2xl text-neutral-600">Days you lost and can prove, told to the client in time. And the money they keep back until the end.</p>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Contract finish" value={terms.finishOn ? dayText(terms.finishOn) : "Not set"} hint={terms.finishOn ? (agreed ? `with ${plural(agreed, "agreed day")}` : "No days agreed yet") : "Enter it below"} />
        <Stat label="Heading for" value={job.health ? dayText(out?.heading ?? job.health.endOn) : "No programme"} hint={out ? (out.late ? `${plural(out.late, "day")} after the contract` : "Inside the contract") : job.handedOverAt ? "Handed over" : ""} alert={!!out?.late} />
        <Stat label="Days lost, not down to us" value={String(lost)} hint={open.length ? `${open.length} not told to the client` : "The client knows them all"} />
        {risk && out && terms.penaltyFils > 0 ? <Stat label="Penalty at risk" value={money(out.penaltyFils)} hint="If nothing is agreed" alert={out.penaltyFils > 0} /> : <Stat label="Next notice by" value={next ? dayText(next) : "None"} hint={next && next < now ? "The time has passed" : "The last day to tell the client"} alert={!!next && next < now} />}
      </div>

      <Section title="What held the job up" aside={<span className="text-sm text-neutral-600">{delays.length ? plural(delays.length, "entry", "entries") : "Clean so far"}</span>}>
        {delays.length === 0 && <Empty>Nothing yet. Changes, permits and invoices that wait too long are noted here by themselves.</Empty>}
        <ul className="divide-y divide-neutral-100">
          {delays.map((d) => {
            const past = d.status === "noted" && !d.ours && d.noticeBy < now;
            return (
              <li key={d.id} className="p-5 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">{d.no}. {d.what} {d.ours ? <Tag>Down to us</Tag> : <Tag tone={past ? "red" : d.status === "agreed" ? "solid" : d.status === "dropped" ? undefined : d.status === "noted" ? "amber" : "outline"}>{past ? "Notice is late" : DELAY_SAYS[d.status]}</Tag>}</p>
                    <p className="mt-0.5 text-neutral-600">{[CAUSES[d.cause].label, `${dayText(d.startedOn)} ${d.endedOn ? `to ${dayText(d.endedOn)}` : "and still going on"}`, d.autoKey && "noted by Fitwise"].filter(Boolean).join(" · ")}</p>
                    <p className="mt-0.5 text-neutral-600">{[
                      d.noticeOn ? `Client told on ${dayText(d.noticeOn)}` : !d.ours && d.status === "noted" && `Tell the client by ${dayText(d.noticeBy)}`,
                      d.proof ? `${plural(d.proof, "site report")} from these days` : "No site report from these days yet",
                      d.decidedAt && `${d.decidedBy}, ${dayText(today(d.decidedAt))}${d.note ? `: ${d.note}` : ""}`,
                    ].filter(Boolean).join(" · ")}</p>
                  </div>
                  <p className="text-right font-medium tabular-nums">{plural(d.status === "noted" || d.ours || !d.days ? d.lasted : d.days, "day")}{d.status !== "noted" && !d.ours && d.days && <span className="block text-xs font-normal text-neutral-600">{d.status === "agreed" ? "agreed" : "asked for"}</span>}</p>
                </div>
                <div className="mt-3 flex flex-wrap items-start gap-2">
                  {d.noticeOn && d.status !== "dropped" && job.jobToken && <a href={`/job/${job.jobToken}/notice/${d.id}`} className="press rounded-full border border-neutral-300 bg-white px-5 py-2 font-medium">Open the letter</a>}
                  {write && !d.endedOn && !d.autoKey && d.status !== "agreed" && <ActionForm action={delayAction} hidden={{ id: d.id, endedOn: now }} buttons={[{ label: "It ended today", intent: "end", variant: "secondary" }]} />}
                </div>
                {run && !d.ours && d.status !== "agreed" && d.status !== "dropped" && !job.handedOverAt && (
                  <details className="mt-3" open={past}>
                    <summary className="font-medium">{d.noticeOn ? "Send it again with other days" : "Tell the client"}</summary>
                    <ActionForm action={delayAction} hidden={{ id: d.id }} className="mt-3" buttons={[{ label: "Put it on their page", intent: "send", confirm: "The client will see this and can agree to the days. Send it?" }]}>
                      <Field label="Days you ask for" hint={`It has lasted ${plural(d.lasted, "day")}. Ask for what it moved the finish, not for more.`}><Input name="days" type="number" min={1} max={730} required defaultValue={d.days ?? d.lasted} className="w-32" /></Field>
                    </ActionForm>
                  </details>
                )}
                {run && (d.status === "sent" || d.status === "discuss") && (
                  <details className="mt-3">
                    <summary className="text-neutral-700">They agreed in a letter or a meeting</summary>
                    <ActionForm action={delayAction} hidden={{ id: d.id }} className="mt-3" buttons={[{ label: "Write it down", intent: "agreed", confirm: "The contract finish moves by these days." }]}>
                      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
                        <Field label="Who agreed"><Input name="by" required maxLength={200} /></Field>
                        <Field label="Days"><Input name="days" type="number" min={1} max={730} required defaultValue={d.days ?? d.lasted} className="w-28" /></Field>
                      </div>
                      <Field label="Where it is written"><Input name="note" maxLength={1000} placeholder="Email of 4 March" /></Field>
                    </ActionForm>
                  </details>
                )}
                {write && d.status === "noted" && (
                  <details className="mt-3">
                    <summary className="text-neutral-700">Change</summary>
                    <ActionForm action={delayAction} hidden={{ id: d.id }} className="mt-3" buttons={[{ label: "Save", intent: "save", variant: "secondary" }]}>{fields(d)}</ActionForm>
                  </details>
                )}
                {run && !d.ours && d.status !== "agreed" && <ActionForm action={delayAction} hidden={{ id: d.id }} className="mt-3" buttons={[d.status === "dropped" ? { label: "Take it up again", intent: "drop", variant: "ghost" } : { label: "Don't claim it", intent: "drop", variant: "ghost", confirm: d.noticeOn ? "It goes off the client's page. The record stays here." : "The record stays, but nobody is reminded any more." }]} />}
              </li>
            );
          })}
        </ul>
        {write && (
          <details className="border-t border-neutral-200 p-5" open={delays.length === 0}>
            <summary className="text-sm font-semibold">Write one down</summary>
            <ActionForm action={addDelay} hidden={{ leadId: job.id }} className="mt-4" buttons={[{ label: "Put it on the record" }]} resetOnOk>{fields()}</ActionForm>
          </details>
        )}
      </Section>

      {pays && (
        <Section id="account" title="Final account" aside={account && <Tag tone={account.status === "agreed" ? "solid" : account.status === "disputed" ? "red" : "amber"}>{{ sent: "Waiting for the client", agreed: "Agreed", disputed: "Questioned" }[account.status]}</Tag>}>
          <div className="space-y-3 p-5 text-sm">
            {price ? (
              <dl className="grid gap-x-8 gap-y-2 tabular-nums sm:grid-cols-2">
                {([["Signed", price.signedFils], [`${plural(price.changes.length, "approved change")}`, price.totalFils - price.signedFils], ["Final price with VAT", price.totalFils], ["Still to come in", price.leftFils]] as const).map(([t, f]) => <div key={t} className="flex justify-between gap-4"><dt className="text-neutral-600">{t}</dt><dd className="font-medium">{money(f)}</dd></div>)}
              </dl>
            ) : <p>The payment stages don&apos;t add up to the contract yet, so there are no closing figures.</p>}
            {account?.decidedAt && <p><span className="font-medium">{account.decidedBy}</span>, {dayText(today(account.decidedAt))}{account.note && `: ${account.note}`}</p>}
            {account && price && account.totalFils !== price.totalFils && <p className="font-medium text-red-700">The client saw {money(account.totalFils)}. The figures have changed since, so send them again.</p>}
            {!job.handedOverAt ? <p className="text-neutral-600">When the client has confirmed the handover, you can send them these figures to agree to.</p>
              : price && (!account || account.status === "disputed" || account.totalFils !== price.totalFils) && <ActionForm action={sendAccount} hidden={{ leadId: job.id }} buttons={[{ label: account ? "Send it again" : "Send the final account", confirm: `Put a final price of ${money(price.totalFils)} on the client's page?` }]} />}
          </div>
        </Section>
      )}

      {(payments.length > 0 || pays) && (pays || can(ctx.role, "view_costs") || !can(ctx.role, "view_procurement")) && (
        <Section id="retention" title="Retention" aside={<span className="text-sm text-neutral-600">{terms.retentionBps ? `${terms.retentionBps / 100}% kept back` : "Nothing kept back"}</span>}>
          {kept.length ? (
            <ul className="divide-y divide-neutral-100">
              {kept.map((p) => (
                <li key={p.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1 p-5 text-sm">
                  <div><p className="flex flex-wrap items-center gap-2 font-medium">{p.name} {p.paidOn ? <Tag tone="solid">Paid</Tag> : p.invoicedOn ? <Tag tone="outline">Invoiced</Tag> : <Tag>Kept by the client</Tag>}</p><p className="mt-0.5 text-neutral-600">{p.paidOn ? `Paid on ${dayText(p.paidOn)}` : `${job.handedOverAt ? "Due" : "Planned for"} ${dayText(p.dueOn)}`}</p></div>
                  <p className="font-medium tabular-nums">{money(p.netFils + p.vatFils)}</p>
                </li>
              ))}
            </ul>
          ) : <Empty>{payments.length ? "The stages are paid in full." : "Plan the payment stages first. The retention is taken out of them."}</Empty>}
          {pays && (
            <details className="border-t border-neutral-200 p-5">
              <summary className="text-sm font-semibold">What the contract says</summary>
              <ActionForm action={saveRetention} hidden={{ leadId: job.id }} className="mt-4" buttons={[{ label: "Save" }]}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="The client keeps back, %" hint="0 for none. Stages with an invoice stay as they are."><Input name="pct" inputMode="decimal" defaultValue={terms.retentionBps / 100} /></Field>
                  <Field label="Defects period, months" hint="Counted from the handover"><Input name="months" type="number" min={0} max={60} defaultValue={terms.defectsMonths} /></Field>
                </div>
                <p className="text-sm text-neutral-600">Half comes back at the handover, half when the defects period ends. VAT is on each invoice for the amount it asks for. Check with your accountant that this fits your contracts.</p>
              </ActionForm>
            </details>
          )}
        </Section>
      )}

      {run && (
        <Section title="Contract time">
          <ActionForm action={saveTime} hidden={{ leadId: job.id }} className="p-5" buttons={[{ label: "Save" }]}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Finish by"><Input name="finishOn" type="date" defaultValue={terms.finishOn ?? ""} /></Field>
              <Field label="Days to give notice of a delay" hint="28 is common. Your contract decides."><Input name="noticeDays" type="number" min={1} max={365} defaultValue={terms.noticeDays} /></Field>
              <Field label="Penalty for each late day, AED"><Input name="penalty" inputMode="decimal" defaultValue={terms.penaltyFils ? terms.penaltyFils / 100 : ""} /></Field>
              <Field label="At most, % of the contract"><Input name="cap" type="number" min={0} max={100} defaultValue={terms.penaltyCapPct} /></Field>
            </div>
          </ActionForm>
        </Section>
      )}
    </>
  );
}
