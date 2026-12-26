import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireStudio } from "@/lib/auth";
import { focusOf } from "@/lib/day";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { waNumber } from "@/lib/uae";
import { Focus } from "./focus";

export const metadata: Metadata = { title: "One by one" };

export default async function FocusPage() {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const cards = await focusOf(ctx);
  const speaks = await tongue();
  return <div {...speaks.around}><Focus cards={cards.map((c) => ({ ...c, title: readable(speaks, c.title), detail: readable(speaks, c.detail), last: c.last && { ...c.last, on: readable(speaks, c.last.on) }, wa: c.phone ? waNumber(c.phone) : null }))} /></div>;
}
