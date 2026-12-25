import Link from "next/link";
import { clockOf, spokenTime } from "@/lib/assistant";
import type { deskOf } from "@/lib/assistant-service";
import { plural } from "@/lib/procurement";
import { RingHere } from "./hear";
import { MoveRest } from "./move-rest";

const FROM = 7, TO = 20;
const place = (clock: string) => { const [h, m] = clock.split(":").map(Number); return Math.min(100, Math.max(0, ((h + m / 60 - FROM) / (TO - FROM)) * 100)); };

/** Everyone's own assistant: the day in its words, a line with what rings when, and who still owes something. */
export function Assistant({ desk }: { desk: Awaited<ReturnType<typeof deskOf>> }) {
  const now = clockOf(new Date());
  return (
    <section id="assistant" aria-label="Your assistant" className="mb-8 scroll-mt-20 grid rounded-[2.5rem] border border-black/5 bg-white shadow-card lg:grid-cols-2">
      <div className={`relative min-w-0 p-6 sm:p-9 ${desk.waiting.length ? "" : "lg:col-span-2"}`}>
        <div className="mb-6 flex items-center gap-4"><span aria-hidden className="orb h-12 w-12 shrink-0 rounded-full"><span /><span /><span /></span><h2 className="text-xl font-semibold tracking-tight">{desk.reminders.length ? "I ring you today" : "I'm keeping your time"}</h2></div>
        <div className="relative h-14" role="img" aria-label={`Your day from 7 am to 8 pm. ${desk.reminders.length ? desk.reminders.map((r) => `${spokenTime(r.at)}: ${r.title}`).join(". ") : "No reminders yet"}`}>
          <div className="absolute inset-x-0 top-7 h-1.5 rounded-full bg-gradient-to-r from-[var(--paint1)] via-[#e3b45a] to-[var(--paint3)]" />
          {[8, 12, 16, 19].map((h) => <span key={h} className="absolute top-10 -translate-x-1/2 whitespace-nowrap text-xs text-neutral-600" style={{ left: `${place(`${h}:00`)}%` }}>{spokenTime(`${h}:00`)}</span>)}
          {desk.reminders.map((r) => <span key={r.at + r.title} title={`${spokenTime(r.at)}: ${r.title}`} className="absolute top-[1.15rem] grid h-6 w-6 -translate-x-1/2 place-items-center rounded-full border-2 border-[var(--brand)] bg-white" style={{ left: `${place(r.at)}%` }}><span className="h-2 w-2 rounded-full bg-[var(--brand)]" /></span>)}
          <span className="absolute top-1 h-9 w-0.5 -translate-x-1/2 rounded bg-neutral-800" style={{ left: `${place(now)}%` }}><span className="absolute -left-1 -top-1 h-2.5 w-2.5 rounded-full bg-neutral-800" /></span>
        </div>
        {desk.reminders.length > 0 ? (
          <ul className="mt-4 flex flex-wrap gap-2">{desk.reminders.slice(0, 4).map((r) => <li key={r.at + r.title} className="max-w-full truncate rounded-full bg-neutral-100 px-4 py-2 text-sm"><span className="font-semibold tabular-nums">{spokenTime(r.at)}</span> {r.title}</li>)}</ul>
        ) : (
          <p className="mt-4 text-sm text-neutral-600">Say or type “Remind me at 4 to call the client”, and I ring at 4.</p>
        )}
        <div className="mt-6 flex flex-wrap gap-2.5 empty:hidden">{desk.evening && desk.left > 0 && <MoveRest left={desk.left} />}<RingHere /></div>
      </div>

      {desk.waiting.length > 0 && (
        <div className="relative min-w-0 border-t border-neutral-200 p-6 sm:p-9 lg:border-l lg:border-t-0">
          <h3 className="text-xl font-semibold tracking-tight">I&apos;m asking others for you</h3>
          <ul className="mt-5 space-y-4">
            {desk.waiting.slice(0, 4).map((w) => (
              <li key={w.id} className="flex items-center gap-3">
                <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#e3b45a] font-semibold text-[#1d1d1f]">{w.who[0]}</span>
                <span className="min-w-0"><span className="block truncate font-medium">{w.title}</span><span className="block truncate text-sm text-neutral-600">{w.who}{w.chased ? `, reminded ${w.chased === 1 ? "once" : `${w.chased} times`}` : w.late ? ", late. I remind them today" : ""}</span></span>
              </li>
            ))}
          </ul>
          {desk.waiting.length > 4 && <Link href="/tasks" className="mt-4 inline-block text-sm font-medium underline underline-offset-4">{plural(desk.waiting.length - 4, "more thing")}</Link>}
        </div>
      )}
    </section>
  );
}
