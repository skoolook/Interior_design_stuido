import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SafetyPaper } from "@/components/safety-paper";
import { Alert, Card, StudioMark } from "@/components/ui";
import { brandStyle } from "@/lib/brand";
import { dayText, today } from "@/lib/procurement";
import { WORKS } from "@/lib/safety";
import { safetyByToken } from "@/lib/safety-service";
import { PrintButton } from "../../po/[token]/print-button";

export const metadata: Metadata = { title: "Safety papers", robots: { index: false, follow: false } };

/** The approved papers, for the building's management. */
export default async function SafetyPackPage({ params }: PageProps<"/safety/[token]">) {
  const row = await safetyByToken((await params).token);
  if (!row) notFound();
  const { pack, lead, studio, papers } = row, s = pack.people;
  const site = [["Runs the site", `${s.lead}, ${s.leadPhone}`], ["First aid", s.firstAider], ["Meeting point in an emergency", s.assembly], ["Nearest hospital", s.hospital]];
  return (
    <main style={brandStyle(studio.brandColor, studio.name)} className="mx-auto max-w-4xl px-4 py-8 sm:py-12 print:p-0">
      <div className="mb-6 print:hidden">{papers.length ? <PrintButton /> : <Alert kind="error">These papers are being updated. Please ask {studio.name} for the latest ones.</Alert>}</div>
      <Card className="p-6 sm:p-10 print:border-0 print:shadow-none">
        <header className="letterhead flex flex-wrap justify-between gap-6"><div className="letterhead-mark"><StudioMark studio={studio} className="h-12 w-12 text-base" /><span aria-hidden>{studio.name}</span></div>
          <div className="text-sm text-neutral-600"><strong className="block text-lg text-neutral-900">{studio.name}</strong><span className="whitespace-pre-line">{studio.address}</span></div>
        </header>
        <h1 className="mt-10 text-2xl font-semibold tracking-tight">Method statements and risk assessments</h1>
        <p className="mt-1 text-neutral-600">{[lead.title, ...[lead.building, lead.community].filter((x) => x && !lead.title.includes(x))].join(", ")}</p>
        {papers.length > 0 && <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2">{site.map(([k, v]) => <div key={k}><dt className="text-neutral-600">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>}
        {papers.map((p, n) => (
          <section key={p.work} className={`mt-10 border-t border-neutral-300 pt-8 ${n ? "print:break-before-page" : ""}`}>
            <h2 className="text-xl font-semibold tracking-tight">{WORKS[p.work].name}</h2>
            <p className="mb-5 mt-1 text-sm text-neutral-600">Version {p.rev}, approved by {p.approvedBy} on {dayText(today(p.approvedAt!))}</p>
            <SafetyPaper body={p.body} />
          </section>
        ))}
        {papers.length > 0 && <p className="mt-10 text-sm text-neutral-600">Risk is probability times severity, each from 1 to 3, with the protection in place: 1 to 2 is low, 3 to 4 is medium, 6 to 9 is high. No work starts at high risk.</p>}
      </Card>
    </main>
  );
}
