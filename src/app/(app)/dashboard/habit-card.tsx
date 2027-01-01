"use client";

import { habitAction } from "@/app/actions/day";
import { ActionForm } from "@/components/action-form";
import { useSay } from "@/components/say";

/** One offer at a time. It says what was noticed before it offers anything. */
export function HabitCard({ id, seen, offer }: { id: string; seen: string; offer: string }) {
  const t = useSay();
  return (
    <section aria-labelledby="habit" className="mb-8 flex gap-5 rounded-[2rem] border border-black/5 bg-white p-6 shadow-card sm:items-center sm:p-7">
      <svg aria-hidden viewBox="0 0 64 64" className="tile tile-sage hidden h-16 w-16 shrink-0 rounded-[28%] p-3.5 sm:block" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M54 32a22 22 0 01-39 14M10 32a22 22 0 0139-14M50 8v11H39M14 56V45h11" /></svg>
      <div className="min-w-0 flex-1">
        <h2 id="habit" className="text-lg font-semibold tracking-tight">{t("Shall I do this for you?")}</h2>
        <p className="mt-1 text-neutral-700"><bdi>{seen}</bdi></p>
        <p className="mt-0.5 text-neutral-700"><bdi>{offer}</bdi></p>
        <ActionForm action={habitAction} hidden={{ key: id }} className="mt-4" buttons={[{ label: "Yes, from now on", intent: "yes" }, { label: "No thanks", intent: "no", variant: "ghost" }]} />
      </div>
    </section>
  );
}
