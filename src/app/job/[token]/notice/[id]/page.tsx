import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { brandStyle } from "@/lib/brand";
import { dayText, plural, today } from "@/lib/procurement";
import { noticeByToken } from "@/lib/terms-service";
import { Alert, Card, StudioMark } from "@/components/ui";
import { PrintButton } from "../../../../po/[token]/print-button";

export const metadata: Metadata = { title: "Notice of delay", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** The notice as a letter, to print or to keep. */
export default async function NoticePage({ params }: PageProps<"/job/[token]/notice/[id]">) {
  const { token, id } = await params;
  const row = await noticeByToken(token, id);
  if (!row) notFound();
  const { lead, client, studio, notice: n, proof, finishOn, wanted } = row;
  const line = "flex justify-between gap-6 border-b border-neutral-200 py-3";
  return (
    <main style={brandStyle(studio.brandColor, studio.name)} className="mx-auto max-w-3xl px-4 py-8 sm:py-12 print:p-0">
      <div className="mb-6 space-y-3 print:hidden">
        {n.status === "agreed" && <Alert kind="ok">{n.decidedBy} agreed on {dayText(today(n.decidedAt!))}.</Alert>}
        <PrintButton />
      </div>
      <Card className="p-6 sm:p-10 print:border-0 print:shadow-none">
        <header className="letterhead flex flex-wrap justify-between gap-6"><div className="letterhead-mark"><StudioMark studio={studio} className="h-12 w-12 text-base" /><span aria-hidden>{studio.name}</span></div>
          <div className="text-sm text-neutral-600"><strong className="block text-lg text-neutral-900">{studio.name}</strong><span className="whitespace-pre-line">{studio.address}</span></div>
          <p className="text-sm text-neutral-600 sm:text-right">Notice {n.no}<span className="block">First given {dayText(n.noticeOn)}</span></p>
        </header>
        <div className="mt-10 text-sm">
          <p className="text-neutral-600">To</p>
          <p className="mt-1 text-lg font-semibold">{client.company || client.name}</p>
          {client.company && <p>{client.name}</p>}
          <p className="text-neutral-600">{[lead.title, ...[lead.building, lead.community].filter((x) => x && !lead.title.includes(x))].join(", ")}</p>
        </div>
        <h1 className="mt-8 text-2xl font-semibold tracking-tight">Notice of delay and request for more time</h1>
        <p className="mt-4">The work was held up by {n.say}, which was not in our hands:</p>
        <p className="mt-3 whitespace-pre-wrap border-l-2 border-neutral-900 pl-4 font-medium">{n.what}</p>
        <dl className="mt-6 text-sm">
          <div className={line}><dt>First day</dt><dd>{dayText(n.startedOn)}</dd></div>
          <div className={line}><dt>Last day</dt><dd>{n.endedOn ? dayText(n.endedOn) : "Still going on"}</dd></div>
          <div className={line}><dt>{n.status === "agreed" ? "More time agreed" : "More time we ask for"}</dt><dd className="font-semibold">{plural(n.days, "day")}</dd></div>
          {finishOn && <div className={line}><dt>Finish day in the contract</dt><dd>{dayText(finishOn)}</dd></div>}
          {wanted && <div className={line}><dt>New finish day</dt><dd className="font-semibold">{dayText(wanted)}</dd></div>}
        </dl>
        <p className="mt-6">{n.status === "agreed" ? "Thank you for agreeing." : `Please agree on your project page, or call us to talk it through.${proof ? " We have site reports from these days and will gladly show you them." : ""}`}</p>
        {!n.endedOn && n.status !== "agreed" && <p className="mt-3">As it is still going on, the number of days may change. We will tell you.</p>}
        <p className="mt-10">{studio.name}</p>
      </Card>
    </main>
  );
}
