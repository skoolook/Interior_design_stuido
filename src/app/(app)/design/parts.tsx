import Link from "next/link";
import { APPROVAL_LABEL, DESIGN_KIND_LABEL, extension, opensIn3d, type ApprovalStatus, type approvalHealth } from "@/lib/approvals";
import type { DesignFile } from "@/lib/design-service";
import { fileSize } from "@/lib/files";
import { ENGLISH, type Tongue } from "@/lib/say";
import { cx } from "@/components/ui";
import { Tag } from "../leads/badges";

const TONE = { todo: "quiet", preparing: "outline", submitted: "outline", changes: "red", approved: "solid", not_needed: "quiet" } as const satisfies Record<ApprovalStatus, string>;
export const ApprovalTag = ({ status, expired, t }: { status: ApprovalStatus; expired?: boolean; t: Tongue["t"] }) => (expired ? <Tag tone="red">{t("Run out")}</Tag> : <Tag tone={TONE[status]}>{t(APPROVAL_LABEL[status])}</Tag>);

/** One block per approval: filled when approved. */
export function ApprovalBar({ health }: { health: ReturnType<typeof approvalHealth> }) {
  return (
    <span aria-hidden className="flex gap-1">
      {Array.from({ length: health.total }, (_, n) => <span key={n} className={cx("h-1.5 flex-1 rounded-full", n < health.done ? "bg-neutral-900" : n < health.done + health.submitted ? "bg-neutral-500" : "bg-neutral-200")} />)}
    </span>
  );
}

/** The newest revision of each file; older ones fold away. */
export function FileList({ files, speaks: { t, ago, list, day } = ENGLISH }: { files: DesignFile[]; speaks?: Tongue }) {
  const groups = [...Map.groupBy(files, (f) => f.name.toLowerCase()).values()].map((g) => [...g].sort((a, b) => b.revision - a.revision));
  const row = (f: DesignFile, old = false) => (
    <Link href={`/design/files/${f.id}`} className={cx("press flex items-center gap-4 px-5 py-3 hover:bg-neutral-50", old && "ps-20")}>
      {!old && <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-neutral-100 text-[11px] font-semibold uppercase text-neutral-700">{opensIn3d(f.name) ? "3D" : extension(f.name).slice(0, 4) || t("File")}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{old ? t("Revision {n}", { n: f.revision }) : <bdi>{f.name}</bdi>}</span>
        <span className="block text-xs text-neutral-600">{list([!old && t(DESIGN_KIND_LABEL[f.kind]), fileSize(f.size), f.by ?? t(f.supplierId ? "the supplier" : "someone who left"), ago(f.createdAt), f.expiresOn && t("valid until {day}", { day: day(f.expiresOn) })])}</span>
      </span>
      {!old && f.revision > 1 && <Tag tone="outline">{t("Rev {n}", { n: f.revision })}</Tag>}
    </Link>
  );
  return (
    <ul className="divide-y divide-neutral-100 text-sm">
      {groups.map(([newest, ...older]) => (
        <li key={newest.id}>
          {row(newest)}
          {older.length > 0 && <details className="pb-2"><summary className="px-5 text-xs text-neutral-600">{t(older.length === 1 ? "One earlier revision" : "{n} earlier revisions", { n: older.length })}</summary>{older.map((f) => <div key={f.id}>{row(f, true)}</div>)}</details>}
        </li>
      ))}
    </ul>
  );
}
