import Link from "next/link";
import type { changesOf } from "@/lib/order-check-service";
import { readDone } from "@/lib/made";
import type { Tongue } from "@/lib/say";
import { Tag } from "../leads/badges";

/** What was changed on the list, by whom, and how far buying was. */
export function Changes({ rows, speaks, one, job, manage }: { rows: Awaited<ReturnType<typeof changesOf>>; speaks: Tongue; /** All of the same item. */ one?: boolean; job?: boolean; /** They may open the item. */ manage?: boolean }) {
  const { t, ago } = speaks;
  return (
    <ul className="divide-y divide-neutral-100">
      {rows.map(({ c, item, job: title }) => (
        <li key={c.id} className="space-y-1 px-5 py-4 text-sm">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {!one && (manage ? <Link className="link" href={`/procurement/items/${c.itemId}`}><bdi>{item}</bdi></Link> : <bdi className="font-medium">{item}</bdi>)}
            <Tag tone={c.stage === "ordered" ? "red" : c.stage === "asked" ? "amber" : "quiet"}>{t(c.stage === "ordered" ? "After it was ordered" : c.stage === "asked" ? "After suppliers were asked" : "Before buying")}</Tag>
            {job && <span className="text-neutral-600"><bdi>{title}</bdi></span>}
          </div>
          <p><span className="text-neutral-600">{t("Was")}:</span> <bdi>{c.was}</bdi></p>
          <p><span className="text-neutral-600">{t("Now")}:</span> <bdi className="font-medium">{c.now}</bdi></p>
          <p className="text-neutral-600">{c.why && <><bdi>{readDone(speaks, c.why)}</bdi>{t(", ")}</>}{t("{who}, {when}", { who: c.byName, when: ago(c.createdAt) })}</p>
        </li>
      ))}
    </ul>
  );
}
