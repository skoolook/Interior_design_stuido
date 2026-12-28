import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { boqFor } from "@/lib/boq-service";
import { actorOf } from "@/lib/procurement-data";
import { levelFor } from "@/lib/segments";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { CHECKED, FIT_OUT } from "@/lib/uae";
import { PageHeader } from "@/components/ui";
import { BoqList } from "./list";

export const metadata: Metadata = { title: "List of works" };

export default async function BoqPage({ params }: PageProps<"/quotes/[id]/list">) {
  const ctx = await requirePermission("price_quotes");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await boqFor(actorOf(ctx), id);
  // Finished quotations are read on their own page, which also says why.
  if (!data) redirect(`/quotes/${id}`);
  const { quote, lead, segment, hints, rates, start, picked, again, stays } = data;
  const speaks = await tongue(), { t, around, back } = speaks;
  const usual = lead.scope === "full_fit_out" ? FIT_OUT[segment]?.[levelFor(lead)] : undefined;
  return (
    <div {...around}>
      <Link href={`/quotes/${id}`} className="text-sm text-neutral-600 hover:text-neutral-900">{back} {quote.number}</Link>
      <div className="mt-3"><PageHeader title={t("List of works")} description={t("{title}. Every trade this job needs, with quantities and your rates. Only people who price see this page.", { title: lead.title })} /></div>
      <BoqList id={id} seen={quote.updatedAt.toISOString()} hints={hints} rates={rates} start={{ kind: start.kind, authority: start.authority, strip: start.strip, furniture: start.furniture }} given={start.given} counted={start.counted} left={start.left} picked={picked} again={again} stays={stays} usual={usual ? { from: usual[0], to: usual[1], checked: speaks.lang === "ar" ? readable(speaks, CHECKED) : CHECKED } : null} />
    </div>
  );
}
