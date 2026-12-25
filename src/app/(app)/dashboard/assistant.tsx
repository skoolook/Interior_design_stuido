import Link from "next/link";
import { clockOf, spokenTime } from "@/lib/assistant";
import type { deskOf } from "@/lib/assistant-service";
import { plural } from "@/lib/procurement";
import { Hear, RingHere } from "./hear";
import { MoveRest } from "./move-rest";

const FROM = 7, TO = 20;
const place = (clock: string) => { const [h, m] = clock.split(":").map(Number); return Math.min(100, Math.max(0, ((h + m / 60 - FROM) / (TO - FROM)) * 100)); };

/** Everyone's own assistant: the day in its words, a line with what rings when, and who still owes something. */
export function Assistant({ desk }: { desk: Awaited<ReturnType<typeof deskOf>> }) {
  const now = clockOf(new Date());
  const [first, ...rest] = desk.lines;
  return (
    <section id="assistant" aria-label="Your assistant" className="mb-8 scroll-mt-20 overflow-hidden rounded-[2rem] bg-[#1d1d1f] text-[#fff] shadow-card">
      <div className="flex flex-col gap-5 p-6 sm:flex-row sm:gap-8 sm:p-9">
        <span aria-hidden className="orb h-20 w-20 shrink-0 rounded-full sm:h-28 sm:w-28"><span /><span /><span /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-balance text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{first}</h2>
          {rest.length > 0 && <p className="mt-3 max-w-2xl text-pretty text-lg text-[#c7c7cc]">{rest.join(" ")}</p>}
          <div className="mt-6 flex flex-wrap gap-2.5"><Hear text={desk.lines.join(" ")} />{desk.evening && desk.left > 0 && <MoveRest left={desk.left} />}<RingHere /></div>
        </div>
      </div>

      <div className="border-t border-[#3a3a3c] px-6 pb-6 pt-5 sm:px-9">
        <div className="relative h-14" role="img" aria-label={`Your day from 7 am to 8 pm. ${desk.reminders.length ? desk.reminders.map((r) => `${spokenTime(r.at)}: ${r.title}`).join(". ") : "No reminders yet"}`}>
          <div className="absolute inset-x-0 top-7 h-1.5 rounded-full bg-gradient-to-r from-[#c4714c] via-[#e3b45a] to-[#7e9676]" />
          {[8, 12, 16, 19].map((h) => <span key={h} className="absolute top-10 -translate-x-1/2 whitespace-nowrap text-xs text-[#a1a1a6]" style={{ left: `${place(`${h}:00`)}%` }}>{spokenTime(`${h}:00`)}</span>)}
          {desk.reminders.map((r) => <span key={r.at + r.title} title={`${spokenTime(r.at)}: ${r.title}`} className="absolute top-[1.15rem] grid h-6 w-6 -translate-x-1/2 place-items-center rounded-full border-2 border-[#1d1d1f] bg-[#fff]" style={{ left: `${place(r.at)}%` }}><span className="h-2 w-2 rounded-full bg-[#b9552f]" /></span>)}
          <span className="absolute top-1 h-9 w-0.5 -translate-x-1/2 rounded bg-[#fff]" style={{ left: `${place(now)}%` }}><span className="absolute -left-1 -top-1 h-2.5 w-2.5 rounded-full bg-[#fff]" /></span>
        </div>
        {desk.reminders.length > 0 ? (
          <ul className="mt-4 flex flex-wrap gap-2">{desk.reminders.slice(0, 4).map((r) => <li key={r.at + r.title} className="max-w-full truncate rounded-full bg-[#2c2c2e] px-4 py-2 text-sm"><span className="font-semibold tabular-nums">{spokenTime(r.at)}</span> {r.title}</li>)}</ul>
        ) : (
          <p className="mt-4 text-sm text-[#c7c7cc]">Say or type “Remind me at 4 to call the client”, and I ring at 4.</p>
        )}
      </div>

      {desk.waiting.length > 0 && (
        <div className="border-t border-[#3a3a3c] px-6 py-5 sm:px-9">
          <h3 className="text-sm font-medium text-[#c7c7cc]">I&apos;m asking others for you</h3>
          <ul className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {desk.waiting.slice(0, 4).map((w) => (
              <li key={w.id} className="flex items-center gap-3">
                <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#e3b45a] font-semibold text-[#1d1d1f]">{w.who[0]}</span>
                <span className="min-w-0"><span className="block truncate font-medium">{w.title}</span><span className="block truncate text-sm text-[#c7c7cc]">{w.who}{w.chased ? `, reminded ${w.chased === 1 ? "once" : `${w.chased} times`}` : w.late ? ", late. I remind them today" : ""}</span></span>
              </li>
            ))}
          </ul>
          {desk.waiting.length > 4 && <Link href="/tasks" className="mt-4 inline-block text-sm font-medium underline underline-offset-4">{plural(desk.waiting.length - 4, "more thing")}</Link>}
        </div>
      )}
    </section>
  );
}
