import { addTask } from "@/app/actions/studio";
import { dayText, today } from "@/lib/procurement";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Select } from "@/components/ui";

export function TaskForm({ people, me, jobs, leadId }: { people: { id: string; name: string; awayTill?: string | null }[]; me: string; jobs?: { id: string; title: string }[]; leadId?: string }) {
  return (
    <ActionForm action={addTask} hidden={leadId ? { leadId } : undefined} buttons={[{ label: "Assign" }]} resetOnOk>
      <Field label="What needs doing?"><Input name="title" required maxLength={300} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Who">
          <Select name="assigneeId" defaultValue={me}>{people.map((p) => <option key={p.id} value={p.id}>{p.id === me ? `${p.name} (me)` : p.awayTill ? `${p.name}, away until ${dayText(p.awayTill)}` : p.name}</option>)}</Select>
        </Field>
        <Field label="By"><Input name="dueOn" type="date" min={today()} defaultValue={today()} /></Field>
        <Field label="Ring at (optional)"><Input name="at" type="time" /></Field>
        <Field label="Type"><Select name="kind"><option value="task">Task</option><option value="follow_up">Client follow-up</option></Select></Field>
        {jobs && (
          <Field label="Job or lead"><Select name="leadId" defaultValue=""><option value="">None</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}</Select></Field>
        )}
      </div>
      <Field label="Details"><Input name="note" maxLength={2000} /></Field>
    </ActionForm>
  );
}
