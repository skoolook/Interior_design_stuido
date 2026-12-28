import type { QuotationStatus } from "@/db/schema";
import { QUOTE_FLOW, QUOTE_STATUS_LABEL } from "@/lib/quotes";
import { ENGLISH, type Say } from "@/lib/say";
import { cx } from "@/components/ui";
import { Tag } from "../leads/badges";

export function QuoteTag({ status, t = ENGLISH.t }: { status: QuotationStatus; t?: Say }) {
  const tone = ({ requested: "outline", pricing: "outline", review: "amber", ready: "solid", sent: "outline", accepted: "solid", declined: "red", superseded: "quiet" } as const)[status];
  return <Tag tone={tone}>{t(QUOTE_STATUS_LABEL[status])}</Tag>;
}

/** Where a quotation is on its way to the client, readable at a glance. */
export function QuoteTrack({ status, t = ENGLISH.t }: { status: QuotationStatus; t?: Say }) {
  const flow = QUOTE_FLOW.filter((s) => s !== "review" || status === "review");
  const at = flow.indexOf(status);
  if (at < 0) return null;
  return (
    <ol className="flex gap-1.5" aria-label={t("Progress")}>
      {flow.map((s, n) => (
        <li key={s} className="min-w-0 flex-1" aria-current={n === at ? "step" : undefined}>
          <span className={cx("block h-1.5 rounded-full", n <= at ? "bg-neutral-900" : "bg-neutral-200")} />
          <span className={cx("mt-2 block whitespace-nowrap text-xs sm:truncate", n === at ? "font-semibold" : "hidden text-neutral-600 sm:block")}>{t(QUOTE_STATUS_LABEL[s])}</span>
        </li>
      ))}
    </ol>
  );
}
