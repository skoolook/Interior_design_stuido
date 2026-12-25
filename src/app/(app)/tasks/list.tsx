import Link from "next/link";
import { setTaskDone } from "@/app/actions/studio";
import { clockOf, spokenTime } from "@/lib/assistant";
import { timeAgo } from "@/lib/leads";
import { dayText, today } from "@/lib/procurement";
import type { TaskRow } from "@/lib/studio-data";
import { cx } from "@/components/ui";
import { Tag } from "../leads/badges";
import { Empty } from "../procurement/parts";

/** Tasks with a round button that ticks them off. */
export function TaskList({ rows, me, empty }: { rows: TaskRow[]; me: string; empty: string }) {
  const now = today();
  if (rows.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ul className="divide-y divide-neutral-100 text-sm">
      {rows.map((t) => (
        <li key={t.id} className="flex items-start gap-3 px-5 py-3.5">
          <form action={setTaskDone}>
            <input type="hidden" name="id" value={t.id} />
            <input type="hidden" name="done" value={t.doneAt ? "0" : "1"} />
            <button
              aria-label={t.doneAt ? `Reopen: ${t.title}` : `Done: ${t.title}`}
              className={cx("press mt-0.5 grid h-6 w-6 place-items-center rounded-full border-2", t.doneAt ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-400 text-transparent hover:text-neutral-400")}
            >
              <svg viewBox="0 0 24 24" aria-hidden className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.500l4.500 4.500L19 7.500" /></svg>
            </button>
          </form>
          <div className="min-w-0 flex-1">
            <p className={cx("font-medium", t.doneAt && "text-neutral-500 line-through")}>
              {t.autoKey?.startsWith("buy:") ? <Link href={`/procurement/rfqs/${t.autoKey.split(":")[1]}`} className="hover:underline">{t.title}</Link> : t.quotationId ? <Link href={`/quotes/${t.quotationId}`} className="hover:underline">{t.title}</Link> : t.autoKey === `stage:${t.leadId}:survey` ? <Link href={`/survey/${t.leadId}`} className="hover:underline">{t.title}</Link> : t.title}
            </p>
            {t.note && t.note !== t.job && <p className="whitespace-pre-wrap text-neutral-600">{t.note}</p>}
            <p className="mt-0.5 text-xs text-neutral-600">
              {t.doneAt ? `Done ${timeAgo(t.doneAt)}` : t.dueOn ? (t.dueOn === now ? "Due today" : `Due ${dayText(t.dueOn)}`) : "No date"}
              {!t.doneAt && t.remindAt && ` at ${spokenTime(clockOf(t.remindAt))}`}
              {!t.doneAt && t.chased > 0 && ` · reminded ${t.chased === 1 ? "once" : `${t.chased} times`}`}
              {t.assigneeId !== me && ` · ${t.assignee ?? "Nobody"}`}
              {t.createdById !== me && t.maker && ` · from ${t.maker}`}
              {t.job && t.leadId && <> · <Link className="hover:underline" href={t.stage === "won" ? `/projects/${t.leadId}` : `/leads/${t.leadId}`}>{t.job}</Link></>}
            </p>
          </div>
          {t.kind === "follow_up" && <Tag tone="outline">Follow-up</Tag>}
          {!t.doneAt && t.dueOn && t.dueOn < now && <Tag tone="red">Late</Tag>}
        </li>
      ))}
    </ul>
  );
}
