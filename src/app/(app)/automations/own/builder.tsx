"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { saveOwnRule, tryOwnRule, type Trial } from "@/app/actions/day";
import type { FormState } from "@/app/actions/auth";
import type { LeadChannel, LeadStage, ProjectType, Role } from "@/db/schema";
import { CHANNEL_LABEL, OPEN_STAGES, PROJECT_TYPE_LABEL, STAGES } from "@/lib/leads";
import { DO, MAX_STEPS, TEAM_ROLES, WHEN, WHEN_KEYS, sentenceIn, whenInfo, type Do, type OwnRule, type OwnStep, type When } from "@/lib/own-rules";
import { ROLE_LABELS } from "@/lib/roles";
import { useTongue } from "@/components/say";
import { Alert, Button, Field, Input, Select, cx } from "@/components/ui";
import { useSaving } from "@/components/use-saving";

type Person = { id: string; name: string };
const EMPTY: OwnRule = { name: "", trigger: { when: "lead_new" }, only: {}, steps: [{ do: "task", who: "sales", text: "", days: 1 }] };

function Part({ n, title, tile, children }: { n: string; title: string; tile: string; children: ReactNode }) {
  return (
    <section className="relative ps-14 sm:ps-16">
      <span aria-hidden className={cx("tile absolute start-0 top-0 grid h-10 w-10 place-items-center rounded-2xl text-base font-semibold text-[#fff]", tile)}>{n}</span>
      <h3 className="pt-1.5 text-xl font-semibold tracking-tight">{title}</h3>
      <div className="mt-3 space-y-4">{children}</div>
    </section>
  );
}

/** Puts an automation together in three parts, and says it back as one sentence. */
export function Builder({ id, start, people, sellers }: { id: string | null; start: OwnRule | null; people: Person[]; sellers: Person[] }) {
  const router = useRouter(), { t, lang } = useTongue();
  const [r, setR] = useState<OwnRule>(() => (start ? { name: start.name, trigger: start.trigger, only: start.only, steps: start.steps } : EMPTY));
  const [trial, setTrial] = useState<{ trial?: Trial; error?: string } | null>(null);
  const [state, dispatch, pending] = useSaving<NonNullable<FormState>>(async (s, fd) => {
    const out = await saveOwnRule(s, fd);
    // The form is empty again for the next one. The page says that it is saved, above the list.
    if (out?.ok) { setR(EMPTY); router.replace("/automations/own?saved=1#made", { scroll: true }); }
    return out;
  });
  const info = whenInfo(r.trigger.when);
  const change = (p: Partial<OwnRule>) => { setR((x) => ({ ...x, ...p })); setTrial(null); };
  const only = (p: Partial<OwnRule["only"]>) => change({ only: JSON.parse(JSON.stringify({ ...r.only, ...p })) });
  const step = (n: number, p: Partial<OwnStep>) => change({ steps: r.steps.map((s, k) => (k === n ? { ...s, ...p } : s)) });
  const number = (v: string) => (v === "" ? (NaN as number) : Number(v));
  const show = (v: number | undefined) => (v == null || Number.isNaN(v) ? "" : v);
  const whole = r.steps.every((s) => s.do === "give" || s.text.trim()) && (!info.stage || r.trigger.stage) && (!info.days || r.trigger.days);

  return (
    <form className="space-y-9" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(); fd.set("id", id ?? ""); fd.set("rule", JSON.stringify(r)); dispatch(fd); }}>
      <h2 className="text-2xl font-semibold tracking-tight">{t(id ? "Change this automation" : "Make one")}</h2>
      <Part n="1" title={t("When this happens")} tile="tile-clay">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("What starts it")}>
            <Select value={r.trigger.when} onChange={(e) => { const when = e.target.value as When; const w = whenInfo(when); change({ trigger: { when, ...(w.stage ? { stage: r.trigger.stage ?? "survey" } : {}), ...(w.days ? { days: r.trigger.days ?? (when === "ending" ? 14 : 7) } : {}) } }); }}>
              {WHEN_KEYS.map((k) => <option key={k} value={k}>{t(WHEN[k].label)}</option>)}
            </Select>
          </Field>
          {info.stage && (
            <Field label={t("Which step")}>
              <Select value={r.trigger.stage} onChange={(e) => change({ trigger: { ...r.trigger, stage: e.target.value as LeadStage } })}>
                {STAGES.filter((s) => r.trigger.when === "stage" ? s.id !== "new" : OPEN_STAGES.includes(s.id)).map((s) => <option key={s.id} value={s.id}>{t(s.label)}</option>)}
              </Select>
            </Field>
          )}
          {info.days && <Field label={t(info.days)}><Input type="number" inputMode="numeric" min={1} max={120} required value={show(r.trigger.days)} onChange={(e) => change({ trigger: { ...r.trigger, days: number(e.target.value) } })} /></Field>}
        </div>
      </Part>

      <Part n="2" title={t("Only for")} tile="tile-sage">
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-neutral-800">{t("Kind of project")} <span className="font-normal text-neutral-600">{t("(none chosen means all)")}</span></legend>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(PROJECT_TYPE_LABEL) as ProjectType[]).map((k) => (
              <label key={k} className="press relative cursor-pointer rounded-full border border-neutral-300 px-4 py-2 text-sm font-medium has-checked:border-neutral-900 has-checked:bg-neutral-900 has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-neutral-500 has-focus-visible:ring-offset-2">
                <input type="checkbox" checked={r.only.types?.includes(k) ?? false} onChange={(e) => { const now = new Set(r.only.types); if (e.target.checked) now.add(k); else now.delete(k); only({ types: now.size ? [...now] : undefined }); }} className="absolute inset-0 cursor-pointer opacity-0" />{t(PROJECT_TYPE_LABEL[k])}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Worth at least (AED)")} hint={t("Leave empty for any size")}><Input type="number" inputMode="numeric" min={1} value={show(r.only.fromAed)} onChange={(e) => only({ fromAed: e.target.value ? Number(e.target.value) : undefined })} /></Field>
          <Field label={t("Came by")}><Select value={r.only.channel ?? ""} onChange={(e) => only({ channel: (e.target.value || undefined) as LeadChannel | undefined })}><option value="">{t("Any way")}</option>{Object.entries(CHANNEL_LABEL).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</Select></Field>
        </div>
      </Part>

      <Part n="3" title={t("Do this")} tile="tile-walnut">
        <ol className="space-y-3">
          {r.steps.map((s, n) => (
            <li key={n} className="rounded-2xl bg-neutral-100 p-4">
              <div className="grid gap-3 sm:grid-cols-[11rem_1fr_7rem]">
                <Field label={t("What")}>
                  <Select value={s.do} onChange={(e) => { const to = e.target.value as Do; step(n, { do: to, who: to === "give" ? (sellers[0]?.id ?? "") : s.do === "give" ? "sales" : s.who, days: to === "tell" || to === "give" ? 0 : s.days }); }}>
                    {(Object.keys(DO) as Do[]).filter((k) => k !== "give" || !["won"].includes(r.trigger.stage ?? "")).map((k) => <option key={k} value={k}>{t(DO[k])}</option>)}
                  </Select>
                </Field>
                <Field label={t("Who")}>
                  <Select value={s.who} onChange={(e) => step(n, { who: e.target.value })}>
                    {s.do === "give" ? sellers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>) : (
                      <>
                        <option value="sales">{t("The lead's salesperson")}</option>
                        <optgroup label={t("Whoever does the work")}>{TEAM_ROLES.map((k: Role) => <option key={k} value={k}>{t(ROLE_LABELS[k])}</option>)}</optgroup>
                        <optgroup label={t("One person")}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
                      </>
                    )}
                  </Select>
                </Field>
                {(s.do === "task" || s.do === "call") && <Field label={t("Days to do it")}><Input type="number" inputMode="numeric" min={0} max={120} required value={show(s.days)} onChange={(e) => step(n, { days: number(e.target.value) })} /></Field>}
              </div>
              {s.do !== "give" && (
                <div className="mt-3">
                  <Field label={t("In words")} hint={t("{client} and {job} are filled in for you")}><Input required maxLength={160} value={s.text} placeholder={t(s.do === "tell" ? "{job} needs a look" : "Call {client} about the samples", { client: "{client}", job: "{job}" })} onChange={(e) => step(n, { text: e.target.value })} /></Field>
                </div>
              )}
              {r.steps.length > 1 && <button type="button" onClick={() => change({ steps: r.steps.filter((_, k) => k !== n) })} aria-label={t("Remove step {n}", { n: n + 1 })} className="mt-2 rounded-full px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-200">{t("Remove")}</button>}
            </li>
          ))}
        </ol>
        {r.steps.length < MAX_STEPS && <Button type="button" variant="secondary" onClick={() => change({ steps: [...r.steps, { do: "task", who: "sales", text: "", days: 1 }] })}>{t("Add another step")}</Button>}
      </Part>

      <div className="rounded-3xl bg-neutral-900 p-5 text-white sm:p-7">
        <p className="text-balance text-lg font-medium leading-snug sm:text-xl" aria-live="polite">{whole ? sentenceIn(r, people, t, lang) : t("Fill in the three parts and it is said back to you here.")}</p>
        {trial?.trial && (
          <div role="status" className="mt-4 border-t border-neutral-600 pt-4 text-sm">
            <p>{trial.trial.count === 0 ? t(trial.trial.timed ? "No lead is due for this right now." : "None of your leads now would fit. New ones may.") : trial.trial.timed ? t(trial.trial.count === 1 ? "It starts with one lead as soon as you save." : "It starts with {n} leads as soon as you save.", { n: trial.trial.count }) : t("It would fit {n} of {m} leads you have now. It runs from the next time this happens.", { n: trial.trial.count, m: trial.trial.of })}</p>
            <ul className="mt-2 space-y-1.5">{trial.trial.leads.map((l, n) => <li key={n}><span className="font-medium"><bdi>{l.title}</bdi>:</span> <bdi>{l.says.join(" · ") || t("changes hands")}</bdi></li>)}</ul>
          </div>
        )}
        {trial?.error && <p role="alert" className="mt-3 text-sm">{t(trial.error)}</p>}
        <button type="button" className="press mt-5 rounded-full border border-neutral-500 px-5 py-2 text-sm font-medium" onClick={async () => setTrial(await tryOwnRule(JSON.stringify(r)).catch(() => ({ error: "No connection. Try again." })))}>{t("Try it on my leads")}</button>
      </div>

      <Field label={t("Name")}><Input required minLength={2} maxLength={80} value={r.name} placeholder={t("Villas get a sample box")} onChange={(e) => change({ name: e.target.value })} className="max-w-md" /></Field>
      {state?.error && <Alert kind="error">{t(state.error)}</Alert>}
      <Button type="submit" disabled={pending}>{t(pending ? "Saving…" : id ? "Save the change" : "Switch it on")}</Button>
    </form>
  );
}
