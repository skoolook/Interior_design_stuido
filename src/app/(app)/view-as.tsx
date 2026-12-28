"use client";

import { viewAs } from "@/app/actions/work";
import type { Role } from "@/db/schema";
import { useTongue } from "@/components/say";
import { ROLE_LABELS } from "@/lib/roles";

/** In the shared demo: see the studio the way each person in it does. */
export function ViewAs({ people, me }: { people: { id: string; name: string; role: Role }[]; me: string }) {
  const { t, around } = useTongue();
  return (
    <form {...around} action={viewAs} className="mb-8 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-white/55 px-4 py-2.5 text-sm print:hidden">
      <label htmlFor="view-as" className="font-medium">{t("See the demo as")}</label>
      <select key={me} id="view-as" name="userId" defaultValue={me} onChange={(e) => e.currentTarget.form?.requestSubmit()} className="min-w-0 flex-1 rounded-full border border-neutral-300 bg-white px-3 py-1.5 sm:max-w-xs">
        {people.map((p) => <option key={p.id} value={p.id}>{t(ROLE_LABELS[p.role])}, {p.name.replace(" (sample)", "")}</option>)}
      </select>
      <noscript><button className="rounded-full bg-neutral-900 px-4 py-1.5 font-medium text-white">{t("Show")}</button></noscript>
    </form>
  );
}
