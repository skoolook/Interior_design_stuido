import type { Metadata } from "next";
import Link from "next/link";
import { Stars } from "@/components/road";
import { Card, PageHeader } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { requirePermission } from "@/lib/auth";
import { reviewsOf } from "@/lib/lifecycle-service";
import { actorOf } from "@/lib/procurement-data";
import { Tag } from "../../leads/badges";

export const metadata: Metadata = { title: "Reviews" };

export default async function ReviewsPage() {
  const rows = await reviewsOf(actorOf(await requirePermission("manage_team")));
  const average = rows.length ? rows.reduce((s, x) => s + x.r.stars, 0) / rows.length : 0;
  const { t, ago, lang, around } = await tongue();
  return (
    <div {...around}>
      <PageHeader title={t("Reviews")} description={rows.length ? t(rows.length === 1 ? "{a} of 5 stars from one client" : "{a} of 5 stars from {n} clients", { a: average.toFixed(1), n: rows.length }) : t("After the handover, the client's own page asks how it went. Their stars and words arrive here.")} />
      <ul className="grid gap-5 md:grid-cols-2">
        {rows.map(({ r, title, owner }) => (
          <li key={r.leadId}><Card className="h-full">
            <p className="text-xl"><Stars n={r.stars} /></p>
            {r.body && <p className="mt-3 whitespace-pre-wrap text-lg" dir="auto">{r.body}</p>}
            <p className="mt-4 text-sm text-neutral-600"><bdi>{r.name}</bdi>{lang === "ar" ? "، " : ", "}{ago(r.createdAt)}{owner && t(", looked after by {name}", { name: owner })}</p>
            <p className="mt-2 flex flex-wrap items-center gap-3 text-sm"><Link href={`/leads/${r.leadId}`} className="font-medium underline underline-offset-4"><bdi>{title}</bdi></Link><Tag tone="outline">{t(r.mayShow ? "You may show it to others" : "Only for you")}</Tag></p>
          </Card></li>
        ))}
      </ul>
    </div>
  );
}
