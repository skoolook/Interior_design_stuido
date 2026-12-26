import { addTask } from "@/app/actions/studio";
import { today } from "@/lib/procurement";
import { ENGLISH, type Tongue } from "@/lib/say";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Select } from "@/components/ui";

export function TaskForm({ people, me, jobs, leadId, say: { t, day } = ENGLISH }: { people: { id: string; name: string; awayTill?: string | null }[]; me: string; jobs?: { id: string; title: string }[]; leadId?: string; say?: Tongue }) {
  return (
    <ActionForm action={addTask} hidden={leadId ? { leadId } : undefined} buttons={[{ label: "Assign" }]} resetOnOk>
      <Field label={t("What needs doing?")}><Input name="title" required maxLength={300} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Who")}>
          <Select name="assigneeId" defaultValue={me}>{people.map((p) => <option key={p.id} value={p.id}>{p.id === me ? t("{who} (me)", { who: p.name }) : p.awayTill ? t("{who}, away until {day}", { who: p.name, day: day(p.awayTill) }) : p.name}</option>)}</Select>
        </Field>
        <Field label={t("By")}><Input name="dueOn" type="date" min={today()} defaultValue={today()} /></Field>
        <Field label={t("Ring at (optional)")}><Input name="at" type="time" /></Field>
        <Field label={t("Type")}><Select name="kind"><option value="task">{t("Task")}</option><option value="follow_up">{t("Client follow-up")}</option></Select></Field>
        {jobs && (
          <Field label={t("Job or lead")}><Select name="leadId" defaultValue=""><option value="">{t("None")}</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}</Select></Field>
        )}
      </div>
      <Field label={t("Details")}><Input name="note" maxLength={2000} /></Field>
    </ActionForm>
  );
}
