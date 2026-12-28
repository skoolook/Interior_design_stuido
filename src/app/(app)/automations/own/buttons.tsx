"use client";

import Link from "next/link";
import { ownRuleAction } from "@/app/actions/day";
import { ActionForm } from "@/components/action-form";
import { useSay } from "@/components/say";
import { cx } from "@/components/ui";
import { useSaving } from "@/components/use-saving";
import { useState } from "react";

export function RuleButtons({ id, name, on: was }: { id: string; name: string; on: boolean }) {
  const [state, dispatch, pending] = useSaving(ownRuleAction);
  const t = useSay();
  const [on, setOn] = useState(was);
  return (
    <div className="flex items-center gap-2 sm:ms-auto">
      {state?.error && <p role="alert" className="text-sm text-red-700">{t(state.error)}</p>}
      <Link href={`/automations/own?edit=${id}#make`} aria-label={t("Change {name}", { name })} className="rounded-full px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100">{t("Change")}</Link>
      <ActionForm action={ownRuleAction} hidden={{ id }} buttons={[{ label: "Delete", intent: "delete", variant: "ghost", confirm: t("Delete {name}? Tasks it already made stay.", { name }) }]} />
      <label className="relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center">
        <input type="checkbox" role="switch" checked={on} aria-label={name} onChange={(e) => { const next = e.currentTarget.checked; setOn(next); const fd = new FormData(); fd.set("id", id); fd.set("intent", next ? "on" : "off"); dispatch(fd); }} className="peer absolute inset-0 z-10 cursor-pointer opacity-0" />
        <span aria-hidden className="absolute inset-0 rounded-full bg-neutral-300 transition-colors peer-checked:bg-neutral-900 peer-focus-visible:ring-2 peer-focus-visible:ring-neutral-500 peer-focus-visible:ring-offset-2" />
        <span aria-hidden className={cx("absolute start-1 h-6 w-6 rounded-full bg-white shadow transition-transform duration-300 peer-checked:translate-x-6 rtl:peer-checked:-translate-x-6", pending && "animate-pulse")} />
      </label>
    </div>
  );
}
