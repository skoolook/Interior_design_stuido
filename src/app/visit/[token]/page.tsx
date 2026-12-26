import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { visitPage } from "@/lib/lead-service";
import { timeText, visitText } from "@/lib/visits";
import { Alert, Card } from "@/components/ui";
import { SlotPicker } from "./picker";

export const metadata: Metadata = { title: "Site visit", robots: { index: false, follow: false } };

export default async function VisitPage({ params, searchParams }: PageProps<"/visit/[token]">) {
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const page = await visitPage(token);
  if (!page) notFound();
  const { lead, studio } = page;
  const open = lead.stage !== "won" && lead.stage !== "lost";
  const booked = open && lead.visitAt && lead.visitAt > new Date() ? lead.visitAt : null;
  const days = page.slots.map((d) => ({ day: d.day, slots: d.slots.map((s) => ({ at: s.toISOString(), label: timeText(s) })) }));
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 sm:py-16">
      <p className="text-sm font-medium text-neutral-600">{studio.name}</p>
      <h1 className="mb-3 mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">{booked ? "See you then." : open ? "When can we come?" : "Thank you."}</h1>
      {sp.thanks === "1" && !booked && <div className="mb-6"><Alert kind="ok">We have your details. Someone will contact you soon.</Alert></div>}
      {booked && (
        <Card className="mb-6 bg-neutral-900 text-white">
          <p className="text-sm text-neutral-300">Your site visit</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight">{visitText(booked)}</p>
          <p className="mt-3 text-sm text-neutral-300">UAE time. Please have the floor plan and any building rules ready if you can.</p>
        </Card>
      )}
      {!open ? <p className="text-lg text-neutral-600">Please contact {studio.name} to plan a visit.</p> : days.length === 0 ? <p className="text-lg text-neutral-600">There are no free hours in the next two weeks. {studio.name} will call you to find a time.</p> : (
        booked ? <details><summary className="font-medium">Choose another time</summary><div className="mt-4"><SlotPicker key={booked.toISOString()} token={token} days={days} label="Move the visit" /></div></details> : <SlotPicker token={token} days={days} label="Book this time" />
      )}
    </main>
  );
}
