import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireStudio } from "@/lib/auth";
import { focusOf } from "@/lib/day";
import { waNumber } from "@/lib/uae";
import { Focus } from "./focus";

export const metadata: Metadata = { title: "One by one" };

export default async function FocusPage() {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const cards = await focusOf(ctx);
  return <Focus cards={cards.map((c) => ({ ...c, wa: c.phone ? waNumber(c.phone) : null }))} />;
}
