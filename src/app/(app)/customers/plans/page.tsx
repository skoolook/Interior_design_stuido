import type { Metadata } from "next";
import { savePlan } from "@/app/actions/customers";
import { ActionForm } from "@/components/action-form";
import { Card, Input, PageHeader, Select } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { requirePermission } from "@/lib/auth";
import { ownPlans } from "@/lib/contact-service";
import { HOW, MAX_STEPS, planOf } from "@/lib/funnel";
import { MESSAGE_KEYS, messageInfo } from "@/lib/messages";
import { SEGMENT_KEYS, segmentInfo } from "@/lib/segments";
import { Tag } from "../../leads/badges";

export const metadata: Metadata = { title: "Follow-up plans" };

export default async function PlansPage() {
  const ctx = await requirePermission("manage_team");
  const own = await ownPlans(ctx.studio.id);
  const { t, around } = await tongue();
  return (
    <div {...around}>
      <PageHeader title={t("Follow-up plans")} description={t("Families decide with the family, shops against an opening date, companies in committees. Each kind of customer has its own rhythm.")} />
      <p className="mb-6 max-w-2xl text-sm text-neutral-600">{t("A plan starts after the first talk. Each step becomes a task on its day, and the next one follows when it is done. It stops when a visit is booked or the lead moves on.")}</p>
      <ul className="space-y-4">
        {SEGMENT_KEYS.map((k) => {
          const steps = planOf(k, own);
          const mine = own.some((o) => o.segment === k);
          return (
            <li key={k}>
              <Card className="p-5">
                <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">{t(segmentInfo(k).label)} {mine && <Tag>{t("Your own")}</Tag>}</h2>
                <ol className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">{steps.map((s) => <li key={s.day} className="rounded-2xl bg-neutral-100 p-4"><span className="font-semibold">{t("Day {n}", { n: s.day })}</span> <span className="text-neutral-600">{t(HOW[s.how])}</span><span className="mt-1 block" dir="auto">{t(s.say)}</span></li>)}</ol>
                <details className="mt-4 text-sm">
                  <summary className="font-medium">{t("Change this plan")}</summary>
                  <ActionForm key={JSON.stringify(steps)} action={savePlan} hidden={{ segment: k }} className="mt-4" buttons={[{ label: "Save the plan", intent: "save" }, ...(mine ? [{ label: "Use the usual plan", intent: "usual", variant: "ghost" as const }] : [])]}>
                    <ol className="space-y-4">
                      {Array.from({ length: Math.min(MAX_STEPS, steps.length + 2) }, (_, n) => (
                        <li key={n} className="grid grid-cols-[5rem_1fr] gap-2 sm:grid-cols-[5rem_8rem_1fr_12rem]">
                          <Input name={`day:${n}`} type="number" min={1} max={365} defaultValue={steps[n]?.day} aria-label={t("Day of step {n}", { n: n + 1 })} placeholder={t("Day")} />
                          <Select name={`how:${n}`} defaultValue={steps[n]?.how ?? "call"} aria-label={t("How, step {n}", { n: n + 1 })}>{Object.entries(HOW).map(([h, l]) => <option key={h} value={h}>{t(l)}</option>)}</Select>
                          <div className="col-span-2 sm:col-span-1"><Input name={`say:${n}`} maxLength={300} defaultValue={steps[n]?.say} aria-label={t("What to do, step {n}", { n: n + 1 })} placeholder={n >= steps.length ? t("Another step") : ""} /></div>
                          <div className="col-span-2 sm:col-span-1"><Select name={`message:${n}`} defaultValue={steps[n]?.message ?? ""} aria-label={t("Ready message, step {n}", { n: n + 1 })}><option value="">{t("No ready message")}</option>{MESSAGE_KEYS.map((m) => <option key={m} value={m}>{t(messageInfo(m).label)}</option>)}</Select></div>
                        </li>
                      ))}
                    </ol>
                    <p className="text-neutral-600">{t("To take a step out, empty its words.")}</p>
                  </ActionForm>
                </details>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
