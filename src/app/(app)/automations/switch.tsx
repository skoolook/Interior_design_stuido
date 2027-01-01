"use client";

import { useRef, useState } from "react";
import { saveAutomation } from "@/app/actions/work";
import { keepValues } from "@/components/action-form";
import { useSay } from "@/components/say";
import { cx } from "@/components/ui";
import type { autoInfo, Rule } from "@/lib/automations";
import { useSaving } from "@/components/use-saving";

/** Saves as soon as it is switched, or when the number of days is left. */
export function AutomationSwitch({ id, info, rule }: { id: string; info: ReturnType<typeof autoInfo>; rule: Rule }) {
  const [state, dispatch, pending, formAction] = useSaving(saveAutomation);
  const t = useSay();
  const [on, setOn] = useState(rule.on);
  const form = useRef<HTMLFormElement>(null);
  const saved = useRef(String(rule.days));
  const send = () => form.current?.requestSubmit();
  return (
    <form ref={form} action={formAction} onSubmit={keepValues(dispatch)} className="flex flex-wrap items-center gap-x-6 gap-y-3 sm:flex-nowrap">
      <input type="hidden" name="key" value={id} />
      <div className="min-w-0 flex-1 basis-full sm:basis-0">
        <p className="font-medium" id={`${id}-name`}>{t(info.label)}</p>
        <p className="mt-0.5 text-sm text-neutral-600" id={`${id}-what`}>{t(info.what)}</p>
        <p className="mt-1 text-xs text-neutral-600">{t(info.for)}</p>
        {state?.error && <p role="alert" className="mt-2 text-sm text-red-700">{t(state.error)}</p>}
      </div>
      {info.days && (
        <label className="flex items-center gap-2 text-sm text-neutral-600">
          {t(info.days.label)}
          <input
            name="days" type="number" inputMode="numeric" min={1} max={info.days.max} required defaultValue={rule.days}
            onBlur={(e) => { if (e.currentTarget.value !== saved.current) { saved.current = e.currentTarget.value; send(); } }}
            className="w-16 rounded-xl border border-neutral-300 bg-white px-2 py-1.5 text-center text-neutral-900 tabular-nums"
          />
        </label>
      )}
      <label className="relative ms-auto inline-flex h-8 w-14 shrink-0 cursor-pointer items-center">
        <input
          type="checkbox" role="switch" name="on" checked={on} aria-labelledby={`${id}-name`} aria-describedby={`${id}-what`}
          onChange={(e) => { setOn(e.currentTarget.checked); queueMicrotask(send); }}
          className="peer absolute inset-0 z-10 cursor-pointer opacity-0"
        />
        <span aria-hidden className="absolute inset-0 rounded-full bg-neutral-300 transition-colors peer-checked:bg-neutral-900 peer-focus-visible:ring-2 peer-focus-visible:ring-neutral-500 peer-focus-visible:ring-offset-2" />
        <span aria-hidden className={cx("absolute start-1 h-6 w-6 rounded-full bg-white shadow transition-transform duration-300 peer-checked:translate-x-6 rtl:peer-checked:-translate-x-6", pending && "animate-pulse")} />
      </label>
    </form>
  );
}
