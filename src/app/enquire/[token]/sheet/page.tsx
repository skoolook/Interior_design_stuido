import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { PrintButton } from "@/app/po/[token]/print-button";
import { Material } from "@/components/material";
import { Qr } from "@/components/qr";
import { enquiryStudio } from "@/lib/lead-service";

export const metadata: Metadata = { title: "Sheet to print", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** One page to print for a lobby, a counter or a welcome pack. */
export default async function SheetPage({ params }: PageProps<"/enquire/[token]/sheet">) {
  const { token } = await params;
  const found = await enquiryStudio(token);
  if (!found) notFound();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const url = `${h.get("x-forwarded-proto") ?? "http"}://${host}/enquire/${token}`;
  const { ally } = found;
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 print:p-0">
      <div className="mb-6 print:hidden"><PrintButton /></div>
      <article className="overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card print:rounded-none print:border-0 print:shadow-none">
        <Material id={token} className="h-40 [print-color-adjust:exact]" />
        <div className="p-8 text-center sm:p-14">
          <p className="font-medium text-neutral-600">{ally ? (ally.kind === "building" ? `For owners and tenants of ${ally.places.length === 1 ? ally.places[0] : ally.name}` : `With ${ally.name}`) : found.studio.name}</p>
          <h1 className="mt-3 text-balance text-4xl font-semibold tracking-tight sm:text-5xl">{ally?.kind === "building" ? "New here? Let's make it yours." : "Planning a new space?"}</h1>
          <p className="mx-auto mt-4 max-w-md text-lg text-neutral-600">Kitchens, wardrobes, floors, whole homes and offices. {ally?.kind === "building" && "We take care of the building's papers too."}</p>
          <Qr text={url} label="QR code for the enquiry page" className="mx-auto mt-8 h-56 w-56" />
          <p className="mt-4 text-lg font-semibold">Scan, and choose when we come by.</p>
          <p className="mt-10 text-sm text-neutral-600">{found.studio.name}</p>
        </div>
      </article>
    </main>
  );
}
