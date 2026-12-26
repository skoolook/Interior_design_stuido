import type { QuotationStatus } from "@/db/schema";
import { QUOTE_FLOW, QUOTE_STATUS_LABEL } from "@/lib/quotes";
import { cx } from "@/components/ui";
import { Tag } from "../leads/badges";

export function QuoteTag({ status }: { status: QuotationStatus }) {
  const tone = ({ requested: "outline", pricing: "outline", review: "amber", ready: "solid", sent: "outline", accepted: "solid", declined: "red", superseded: "quiet" } as const)[status];
  return <Tag tone={tone}>{QUOTE_STATUS_LABEL[status]}</Tag>;
}

/** Where a quotation is on its way to the client, readable at a glance. */
export function QuoteTrack({ status }: { status: QuotationStatus }) {
  const flow = QUOTE_FLOW.filter((s) => s !== "review" || status === "review");
  const at = flow.indexOf(status);
  if (at < 0) return null;
  return (
    <ol className="flex gap-1.5" aria-label="Progress">
      {flow.map((s, n) => (
        <li key={s} className="min-w-0 flex-1" aria-current={n === at ? "step" : undefined}>
          <span className={cx("block h-1.5 rounded-full", n <= at ? "bg-neutral-900" : "bg-neutral-200")} />
          <span className={cx("mt-2 block whitespace-nowrap text-xs sm:truncate", n === at ? "font-semibold" : "hidden text-neutral-600 sm:block")}>{QUOTE_STATUS_LABEL[s]}</span>
        </li>
      ))}
    </ol>
  );
}
