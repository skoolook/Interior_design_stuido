import Link from "next/link";
import { clockOf } from "@/lib/assistant";
import type { deskOf } from "@/lib/assistant-service";
import { readable } from "@/lib/made";
import type { Tongue } from "@/lib/say";
import { RingHere } from "./hear";
import { MoveRest } from "./move-rest";

const FROM = 7, TO = 20;
const place = (clock: string) => { const [h, m] = clock.split(":").map(Number); return Math.min(100, Math.max(0, ((h + m / 60 - FROM) / (TO - FROM)) * 100)); };

/** Everyone's own assistant: the day in its words, a line with what rings when, and who still owes something. */
export function Assistant({ desk, speaks }: { desk: Awaited<ReturnType<typeof deskOf>>; speaks: Tongue }) {
  const { t, hour } = speaks, own = (s: string) => readable(speaks, s);
  const now = clockOf(new Date());
  return (
    <section id="assistant" aria-label={t("Your assistant")} className="mb-8 scroll-mt-20 grid rounded-[2.5rem] border border-black/5 bg-white shadow-card lg:grid-cols-2">
      <div className={`relative min-w-0 p-6 sm:p-9 ${desk.waiting.length ? "" : "lg:col-span-2"}`}>
        <div className="mb-6 flex items-center gap-4"><span aria-hidden className="orb h-12 w-12 shrink-0 rounded-full"><span /><span /><span /></span><h2 className="text-xl font-semibold tracking-tight">{desk.reminders.length ? t("I ring you today") : t("I'm keeping your time")}</h2></div>
        {/* Time runs from left to right in both languages. */}
        <div dir="ltr" className="relative h-14" role="img" aria-label={`${t("Your day from {a} to {b}", { a: hour("07:00"), b: hour("20:00") })}. ${desk.reminders.length ? desk.reminders.map((r) => `${hour(r.at)}: ${own(r.title)}`).join(". ") : t("No reminders yet")}`}>
          <div className="absolute inset-x-0 top-7 h-1.5 rounded-full bg-gradient-to-r from-[var(--paint1)] via-[#e3b45a] to-[var(--paint3)]" />
          {[8, 12, 16, 19].map((h) => <span key={h} className="absolute top-10 -translate-x-1/2 whitespace-nowrap text-xs text-neutral-600" style={{ left: `${place(`${h}:00`)}%` }}>{hour(`${String(h).padStart(2, "0")}:00`)}</span>)}
          {desk.reminders.map((r) => <span key={r.at + r.title} title={`${hour(r.at)}: ${own(r.title)}`} className="absolute top-[1.15rem] grid h-6 w-6 -translate-x-1/2 place-items-center rounded-full border-2 border-[var(--brand)] bg-white" style={{ left: `${place(r.at)}%` }}><span className="h-2 w-2 rounded-full bg-[var(--brand)]" /></span>)}
          <span className="absolute top-1 h-9 w-0.5 -translate-x-1/2 rounded bg-neutral-800" style={{ left: `${place(now)}%` }}><span className="absolute -left-1 -top-1 h-2.5 w-2.5 rounded-full bg-neutral-800" /></span>
        </div>
        {desk.reminders.length > 0 ? (
          <ul className="mt-4 flex flex-wrap gap-2">{desk.reminders.slice(0, 4).map((r) => <li key={r.at + r.title} className="max-w-full truncate rtl:whitespace-normal rounded-full bg-neutral-100 px-4 py-2 text-sm"><span className="font-semibold tabular-nums">{hour(r.at)}</span> <bdi>{own(r.title)}</bdi></li>)}</ul>
        ) : (
          <p className="mt-4 text-sm text-neutral-600">{t("Say or type “Remind me at 4 to call the client”, and I ring at 4.")}</p>
        )}
        <div className="mt-6 flex flex-wrap gap-2.5 empty:hidden">{desk.evening && desk.left > 0 && <MoveRest left={desk.left} />}<RingHere /></div>
      </div>

      {desk.waiting.length > 0 && (
        <div className="relative min-w-0 border-t border-neutral-200 p-6 sm:p-9 lg:border-s lg:border-t-0">
          <h3 className="text-xl font-semibold tracking-tight">{t("I'm asking others for you")}</h3>
          <ul className="mt-5 space-y-4">
            {desk.waiting.slice(0, 4).map((w) => (
              <li key={w.id} className="flex items-center gap-3">
                <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#e3b45a] font-semibold text-[#1d1d1f]">{w.who[0]}</span>
                <span className="min-w-0"><span dir="auto" className="block truncate rtl:line-clamp-2 rtl:whitespace-normal rtl:text-right font-medium">{own(w.title)}</span><span className="block truncate text-sm text-neutral-600">{speaks.lang === "ar" ? speaks.list([w.who, w.chased ? t("reminders: {n}", { n: w.chased }) : w.late && t("late. I remind them today")]) : `${w.who}${w.chased ? `, reminded ${w.chased === 1 ? "once" : `${w.chased} times`}` : w.late ? ", late. I remind them today" : ""}`}</span></span>
              </li>
            ))}
          </ul>
          {desk.waiting.length > 4 && <Link href="/tasks" className="mt-4 inline-block text-sm font-medium underline underline-offset-4">{t("{n} more", { n: desk.waiting.length - 4 })}</Link>}
        </div>
      )}
    </section>
  );
}
