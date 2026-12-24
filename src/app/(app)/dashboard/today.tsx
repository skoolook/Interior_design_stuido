import Link from "next/link";
import { dayText } from "@/lib/procurement";
import type { Task } from "@/lib/today";
import { cx } from "@/components/ui";
import { Tag } from "../leads/badges";

export const ICON: Record<Task["kind"], string> = {
  call: "M6 4h3l1.500 4-2 1.500a11 11 0 006 6l1.500-2 4 1.500v3a2 2 0 01-2 2A16 16 0 014 6a2 2 0 012-2z",
  chase: "M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z",
  receive: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  approve: "M5 12.500l4.500 4.500L19 7.500",
  send: "M4 12l16-8-6 16-3-7z",
  review: "M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l4 4",
  price: "M4 4h9l7 7-9 9-7-7zM8.500 8.500h.01",
  deliver: "M4 12l16-8-6 16-3-7z",
  todo: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  unblock: "M12 4l9 16H3zM12 10v4M12 17h.01",
  invoice: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  collect: "M12 3v18M16.500 7.500c-1-1.500-2.500-2-4.500-2-2.500 0-4 1.200-4 3 0 4.500 9 2 9 6.500 0 2-2 3.200-4.800 3.200-2.200 0-4-.8-5-2.400",
  fix: "M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3",
  assign: "M10 11a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM3 20c0-4 3-6 7-6 1.500 0 3 .3 4 1M18 13v6M15 16h6",
  pay: "M3 7h18v11H3zM3 11h18M7 15h3",
};
const SHOWN = 6;

export const Icon = ({ d, className = "h-5 w-5" }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

const Row = ({ t }: { t: Task }) => (
  <li className="flex items-center gap-2 pr-4 transition-colors hover:bg-neutral-50">
    <Link href={t.href} className="flex min-w-0 flex-1 items-center gap-4 py-3.5 pl-5 pr-1">
      <span className={cx("grid h-10 w-10 shrink-0 place-items-center rounded-xl", t.late ? "bg-red-50 text-red-700" : "bg-neutral-100 text-neutral-800")}>
        <Icon d={ICON[t.kind]} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{t.title}</span>
        <span className="block truncate text-sm text-neutral-600">{t.detail}</span>
      </span>
    </Link>
    {t.late && <Tag tone="red">Late</Tag>}
    {t.phone ? (
      <a href={`tel:${t.phone.replace(/[^+\d]/g, "")}`} aria-label={t.title} className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-neutral-900 text-white hover:bg-neutral-700">
        <Icon d={ICON.call} />
      </a>
    ) : (
      <svg viewBox="0 0 24 24" aria-hidden className="h-4 w-4 shrink-0 text-neutral-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 5l7 7-7 7" />
      </svg>
    )}
  </li>
);

export function Today({ tasks, later, done, week, today }: { tasks: Task[]; /** Own tasks that aren't due yet, soonest first. */ later: { id: string; title: string; dueOn: string | null }[]; done: number; week: { day: string; count: number }[]; today: string }) {
  const all = done + tasks.length;
  const part = all ? done / all : 1;
  const R = 52;
  const C = 2 * Math.PI * R;
  return (
    <section aria-label="Today" className="mb-8 grid overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card lg:grid-cols-[17rem_1fr]">
      <div className="flex items-center gap-5 border-b border-neutral-200 p-6 lg:flex-col lg:justify-center lg:border-b-0 lg:border-r lg:p-8">
        <div className="relative w-28 shrink-0 lg:w-40">
          <svg viewBox="0 0 120 120" className="-rotate-90" role="img" aria-label={tasks.length ? `${done} done today, ${tasks.length} to do` : "Everything is done"}>
            <circle cx="60" cy="60" r={R} fill="none" strokeWidth="9" className="stroke-neutral-200" />
            {part > 0 && <circle cx="60" cy="60" r={R} fill="none" strokeWidth="9" strokeLinecap="round" className="ring-fill stroke-neutral-900" strokeDasharray={C} strokeDashoffset={C * (1 - part)} style={{ "--ring": C } as React.CSSProperties} />}
          </svg>
          <div aria-hidden className="absolute inset-0 grid place-content-center text-center">
            {tasks.length ? (
              <>
                <span className="text-3xl font-semibold leading-none tracking-tight tabular-nums lg:text-5xl">{tasks.length}</span>
                <span className="mt-1 text-xs text-neutral-600">to do</span>
              </>
            ) : (
              <svg viewBox="0 0 24 24" className="h-12 w-12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d={ICON.approve} />
              </svg>
            )}
          </div>
        </div>
        <div className="lg:text-center">
          <p className="font-medium">{done ? `${done} ${done === 1 ? "thing" : "things"} done today` : tasks.length ? "Start with the first one" : "All clear"}</p>
          <ul aria-label="Days you were active this week" className="mt-3 flex gap-1 sm:gap-1.5 lg:justify-center">
            {week.map(({ day, count }) => {
              const name = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(day));
              return (
                <li
                  key={day}
                  aria-label={`${name}: ${count ? `${count} done` : "nothing logged"}`}
                  className={cx("grid h-5 w-5 place-items-center rounded-full text-[10px] sm:h-6 sm:w-6 sm:text-[11px] font-semibold", count ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-600", day === today && "ring-2 ring-neutral-400 ring-offset-2 ring-offset-white")}
                >
                  <span aria-hidden>{name[0]}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      {tasks.length === 0 ? (
        <div className="grid place-content-center p-10 text-center">
          <h2 className="text-2xl font-semibold tracking-tight">You&apos;re all caught up.</h2>
          <p className="mt-2 text-neutral-600">New leads, approvals, deliveries and bills will show up here when they need you.</p>
        </div>
      ) : (
        <div className="min-w-0">
          <div className="flex items-baseline justify-between gap-4 px-5 pb-1 pt-5"><h2 className="text-lg font-semibold tracking-tight">Do next</h2>{tasks.length > 1 && <Link href="/focus" className="text-sm font-medium underline-offset-4 hover:underline">One by one</Link>}</div>
          <ul className="divide-y divide-neutral-100">{tasks.slice(0, SHOWN).map((t) => <Row key={t.key} t={t} />)}</ul>
          {tasks.length > SHOWN && (
            <details className="border-t border-neutral-100">
              <summary className="px-5 py-3.5 text-sm font-medium">{tasks.length - SHOWN} more</summary>
              <ul className="divide-y divide-neutral-100 border-t border-neutral-100">{tasks.slice(SHOWN, 60).map((t) => <Row key={t.key} t={t} />)}</ul>
            </details>
          )}
        </div>
      )}
      {later.length > 0 && (
        <Link href="/tasks" className="flex items-center justify-between gap-4 border-t border-neutral-200 px-5 py-3.5 text-sm transition-colors hover:bg-neutral-50 lg:col-span-2 lg:px-8">
          <span className="min-w-0 truncate"><span className="font-medium">Coming up:</span> <span className="text-neutral-600">{later[0].title}{later[0].dueOn && `, ${dayText(later[0].dueOn)}`}</span></span>
          {later.length > 1 && <span className="shrink-0 text-neutral-600">and {later.length - 1} more</span>}
        </Link>
      )}
    </section>
  );
}
