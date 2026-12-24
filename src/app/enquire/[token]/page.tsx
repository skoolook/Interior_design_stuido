import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ScenePicture } from "@/components/room/scene-picture";
import { Card } from "@/components/ui";
import { TYPE_OF, questionsFor } from "@/lib/funnel";
import { enquiryStudio } from "@/lib/lead-service";
import { suggestRooms } from "@/lib/room-service";
import { segmentInfo, type Segment } from "@/lib/segments";
import { EnquiryForm } from "./form";

export const metadata: Metadata = { title: "Tell us about your project", robots: { index: false, follow: false } };

/** What each kind of customer comes for. */
const HEAD: Record<Segment, [string, string]> = {
  luxury_villa: ["A villa made for you.", "Discreet work, natural materials, and one person who answers for all of it."],
  family_home: ["A home that works for the whole family.", "Storage, light and rooms that grow with your children, with a price before anything starts."],
  apartment: ["Make the most of your apartment.", "Smart joinery, a clear price, and the building's papers done for you."],
  rental: ["Ready for guests, on time.", "One package for the whole unit: furnished and handed over ready."],
  small_office: ["An office people like to come to.", "Desks, meeting rooms and approvals from one team, around your lease date."],
  corporate: ["A workplace that fits your company.", "Planned, priced and built in stages, with papers for every approval."],
  shop: ["Open your shop on the day you planned.", "Mall rules, drawings and fit-out, worked back from your opening date."],
  restaurant: ["Your restaurant, from shell to first cover.", "Kitchen, seating and approvals, worked back from your opening date."],
  hotel: ["Rooms your guests come back to.", "Renovated floor by floor, while you stay open."],
  clinic: ["A calm place that passes inspection.", "Layouts with the licence in mind, and surfaces that clean easily."],
  school: ["Ready before the bell rings.", "Work planned into the holidays, with safe, hard-wearing materials."],
  developer: ["Units that sell themselves.", "From the show unit to the last handover, at a price per unit."],
  government: ["Delivered to the specification.", "Clear documents, approved materials and a programme you can check."],
};

export default async function EnquirePage({ params }: PageProps<"/enquire/[token]">) {
  const { token } = await params;
  const found = await enquiryStudio(token);
  if (!found) notFound();
  const kind = found.campaign?.segment;
  const [title, text] = kind ? HEAD[kind] : ["Tell us about your space.", "It takes a minute. Then choose when we come and see it."];
  const rooms = kind ? await suggestRooms(found.studio.id, kind, segmentInfo(kind).level) : [];
  return (
    <main className={`mx-auto px-4 py-10 sm:py-16 ${kind ? "max-w-5xl" : "max-w-2xl"}`}>
      <p className="text-sm font-medium text-neutral-600">{found.studio.name}</p>
      <h1 className="mb-3 mt-2 max-w-3xl text-balance text-4xl font-semibold tracking-tight sm:text-6xl">{title}</h1>
      <p className="mb-8 max-w-2xl text-lg text-neutral-600">{text}</p>
      {rooms.length > 0 && (
        <ul aria-label="Ideas" tabIndex={0} className="-mx-4 mb-10 flex snap-x gap-4 overflow-x-auto px-4 pb-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:px-0">
          {rooms.map((r) => <li key={r.key} className="w-72 shrink-0 snap-center overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card sm:w-auto"><ScenePicture data={r.data} mats={r.mats} className="h-48 bg-neutral-100 p-2" /><div className="p-5 text-sm"><h2 className="text-lg font-semibold tracking-tight">{r.label}</h2><p className="text-neutral-600">{r.hint}</p></div></li>)}
        </ul>
      )}
      <div className="mx-auto max-w-2xl">
        {kind && <h2 className="mb-4 text-2xl font-semibold tracking-tight">Tell us about it. It takes a minute.</h2>}
        <Card><EnquiryForm token={token} studio={found.studio.name} known={kind && { segment: kind, type: TYPE_OF[kind], questions: questionsFor(kind) }} /></Card>
      </div>
    </main>
  );
}
