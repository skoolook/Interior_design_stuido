import Link from "next/link";
import { setTaskDone } from "@/app/actions/studio";
import { clockOf, spokenTime } from "@/lib/assistant";
import { timeAgo } from "@/lib/leads";
import { readable } from "@/lib/made";
import { ENGLISH, type Tongue } from "@/lib/say";
import { today } from "@/lib/procurement";
import type { TaskRow } from "@/lib/studio-data";
import { cx } from "@/components/ui";
import { Tag } from "../leads/badges";
import { Empty } from "../procurement/parts";

/** Tasks with a round button that ticks them off. */
export function TaskList({ rows, me, empty, say = ENGLISH }: { rows: TaskRow[]; me: string; empty: string; say?: Tongue }) {
  const now = today(), { t, day } = say, own = (s: string) => readable(say, s);
  if (rows.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ul className="divide-y divide-neutral-100 text-sm">
      {rows.map((r) => (
        <li key={r.id} className="flex items-start gap-3 px-5 py-3.5">
          <form action={setTaskDone}>
            <input type="hidden" name="id" value={r.id} />
            <input type="hidden" name="done" value={r.doneAt ? "0" : "1"} />
            <button
              aria-label={r.doneAt ? t("Reopen: {task}", { task: own(r.title) }) : t("Done: {task}", { task: own(r.title) })}
              className={cx("press mt-0.5 grid h-6 w-6 place-items-center rounded-full border-2", r.doneAt ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-400 text-transparent hover:text-neutral-400")}
            >
              <svg viewBox="0 0 24 24" aria-hidden className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.500l4.500 4.500L19 7.500" /></svg>
            </button>
          </form>
          <div className="min-w-0 flex-1">
            <p className={cx("font-medium", r.doneAt && "text-neutral-500 line-through")}>
              {r.autoKey?.startsWith("buy:") ? <Link href={`/procurement/rfqs/${r.autoKey.split(":")[1]}`} className="hover:underline"><bdi>{own(r.title)}</bdi></Link> : r.quotationId ? <Link href={`/quotes/${r.quotationId}`} className="hover:underline"><bdi>{own(r.title)}</bdi></Link> : r.autoKey === `stage:${r.leadId}:survey` ? <Link href={`/survey/${r.leadId}`} className="hover:underline"><bdi>{own(r.title)}</bdi></Link> : <bdi>{own(r.title)}</bdi>}
            </p>
            {r.note && r.note !== r.job && <p className="whitespace-pre-wrap text-neutral-600"><bdi>{own(r.note)}</bdi></p>}
            <p className="mt-0.5 text-xs text-neutral-600">
              {r.doneAt ? t("Done {when}", { when: say.lang === "ar" ? day(today(r.doneAt)) : timeAgo(r.doneAt) }) : r.dueOn ? (r.dueOn === now ? t("Due today") : t("Due {day}", { day: day(r.dueOn) })) : t("No date")}
              {!r.doneAt && r.remindAt && ` ${t("at {time}", { time: say.lang === "ar" ? clockOf(r.remindAt) : spokenTime(clockOf(r.remindAt)) })}`}
              {!r.doneAt && r.chased > 0 && ` · ${t("reminders: {n}", { n: r.chased })}`}
              {r.assigneeId !== me && <> · <bdi>{r.assignee ?? t("Nobody")}</bdi></>}
              {r.createdById !== me && r.maker && ` · ${t("from {who}", { who: r.maker })}`}
              {r.job && r.leadId && <> · <Link className="hover:underline" href={r.stage === "won" ? `/projects/${r.leadId}` : `/leads/${r.leadId}`}><bdi>{r.job}</bdi></Link></>}
            </p>
          </div>
          {r.kind === "follow_up" && <Tag tone="outline">{t("Follow-up")}</Tag>}
          {!r.doneAt && r.dueOn && r.dueOn < now && <Tag tone="red">{t("Late")}</Tag>}
        </li>
      ))}
    </ul>
  );
}
