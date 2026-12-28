import Link from "next/link";
import type { Role } from "@/db/schema";
import type { toCollect } from "@/lib/client-money";
import { DESKS, daysHeld, isStuck, type Desk } from "@/lib/flow";
import { SELLING_ROLES } from "@/lib/leads";
import { addDays, moneyShort, plural } from "@/lib/procurement";
import type { OrderRow } from "@/lib/procurement-data";
import { QUOTE_STATUS_LABEL } from "@/lib/quotes";
import type { QuoteRow } from "@/lib/studio-data";
import type { BoardRow, Seller } from "@/lib/team-data";
import { readable } from "@/lib/made";
import type { Tongue } from "@/lib/say";
import { cx } from "@/components/ui";
import { Tag } from "../leads/badges";
import { Empty, Section, linkClass } from "../procurement/parts";
import { TargetBar } from "../team/target";

type Props = { role: Role; userId: string; moves: BoardRow[]; quotes: QuoteRow[]; orders: OrderRow[]; people: Seller[]; collect: Awaited<ReturnType<typeof toCollect>> | null; today: string; speaks: Tongue };
const more = (href: string, label: string) => <Link className={`${linkClass} text-sm`} href={href}>{label}</Link>;
const row = "flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-neutral-50";

function Rows({ items, empty }: { items: { key: string; href: string; title: string; detail: string; tag: string; hot?: boolean }[]; empty: string }) {
  if (!items.length) return <Empty>{empty}</Empty>;
  return (
    <ul className="divide-y divide-neutral-100 text-sm">
      {items.slice(0, 6).map((i) => (
        <li key={i.key}>
          <Link href={i.href} className={row}>
            <span className="min-w-0"><span dir="auto" className="block truncate font-medium rtl:text-right">{i.title}</span><span dir="auto" className="block truncate text-neutral-600 rtl:text-right">{i.detail}</span></span>
            <span className="shrink-0 whitespace-nowrap"><Tag tone={i.hot ? "red" : "quiet"}>{i.tag}</Tag></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** What each role looks at after their list: the part of the studio they carry. */
export function RolePanels({ role, userId, moves, quotes, orders, people, collect, today, speaks }: Props) {
  const { t, day, list: line } = speaks;
  const manager = role === "owner" || role === "sales_manager";
  const now = new Date();
  const held = (list: BoardRow[]) =>
    list
      .sort((a, b) => a.move.since.getTime() - b.move.since.getTime())
      .map((r) => ({ key: r.id, href: r.href, title: r.title, detail: line([readable(speaks, r.move.what), r.move.who]), tag: readable(speaks, plural(daysHeld(r.move, now), "day")), hot: isStuck(r.move, now) }));
  const at = (desk: Desk) => moves.filter((r) => r.move.desk === desk);
  const stuck = moves.filter((r) => isStuck(r.move, now));
  const toPrice = quotes.filter((q) => (q.status === "requested" || q.status === "pricing") && (!q.estimatorId || q.estimatorId === userId));
  const coming = orders.filter((o) => (o.status === "sent" || o.status === "approved") && o.delivery !== "full").sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));

  return (
    <>
      {(manager || role === "sales_coordinator") && moves.length > 0 && (
        <section className="mb-8" aria-labelledby="desks">
          <div className="mb-3 flex items-end justify-between"><h2 id="desks" className="text-lg font-semibold tracking-tight">{t("Whose move it is")}</h2>{more("/board", t("Live board"))}</div>
          <ul className="grid grid-cols-4 gap-2 sm:grid-cols-7 sm:gap-3">
            {(Object.keys(DESKS) as Desk[]).map((d) => {
              const late = at(d).filter((r) => isStuck(r.move, now)).length;
              return (
                <li key={d}>
                  <Link href={`/board#${d}`} className={cx("lift block rounded-2xl border border-black/5 p-3 shadow-card sm:p-4", late ? "bg-neutral-900 text-white" : "bg-white")}>
                    <span className="block text-2xl font-semibold tracking-tight tabular-nums">{at(d).length}</span>
                    <span className={cx("block truncate text-xs sm:text-sm", late ? "text-neutral-300" : "text-neutral-600")}>{t(DESKS[d])}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {stuck.length > 0 && <div className="mt-4"><Section title={t("Waiting too long")}><Rows items={held(stuck)} empty="" /></Section></div>}
        </section>
      )}

      {manager && people.some((p) => p.role === "salesperson") && (
        <Section title={t("Sales team this month")} aside={more("/team/results", t("All results"))}>
          <ul className="grid gap-x-10 gap-y-6 p-5 sm:grid-cols-2">
            {people.filter((p) => p.role === "salesperson").map((p) => <li key={p.id}><p className="mb-1 text-sm font-medium"><bdi>{p.name}</bdi></p><TargetBar t={t} wonAed={p.wonAed} targetAed={p.targetAed} /></li>)}
          </ul>
        </Section>
      )}

      {role === "estimator" && (
        <Section title={t("To price")} aside={more("/quotes", t("All quotations"))}>
          <Rows
            empty={t("Nothing to price right now.")}
            items={toPrice.sort((a, b) => (a.neededOn ?? "9999").localeCompare(b.neededOn ?? "9999")).map((q) => ({ key: q.id, href: `/quotes/${q.id}`, title: `${q.number}, ${q.title}`, detail: line([t(QUOTE_STATUS_LABEL[q.status]), q.owner ? t("for {name}", { name: q.owner }) : t("for sales")]), tag: q.neededOn ? t("Needed {day}", { day: day(q.neededOn) }) : t("No date"), hot: !!q.neededOn && q.neededOn <= today }))}
          />
        </Section>
      )}

      {role === "designer" && <Section title={t("Layouts to make")} aside={more("/experience", t("Experience centre"))}><Rows items={held(at("design"))} empty={t("No leads are waiting for a layout.")} /></Section>}

      {role === "buyer" && (
        <Section title={t("On its way")} aside={more("/procurement/orders", t("All orders"))}>
          <Rows empty={t("No open orders.")} items={coming.map((o) => ({ key: o.id, href: `/procurement/orders/${o.id}`, title: `${o.number}, ${o.supplier}`, detail: o.job ?? "", tag: o.due ? t("Due {day}", { day: day(o.due) }) : t("No date"), hot: !!o.due && o.due < today }))} />
        </Section>
      )}

      {role === "accountant" && collect && (
        <Section title={t("Coming in")} aside={more("/accounts", t("Accounts"))}>
          <Rows empty={t("No client payments are open.")} items={collect.rows.map((p) => ({ key: p.id, href: `/projects/${p.leadId}#payments`, title: `${p.client}, ${p.name}`, detail: line([moneyShort(p.grossFils), p.invoiceNo ?? (p.dueOn <= addDays(today, 5) && t("to invoice"))]), tag: t("Due {day}", { day: day(p.dueOn) }), hot: p.dueOn < today }))} />
        </Section>
      )}
      {!SELLING_ROLES.includes(role) && role !== "sales_coordinator" && role !== "accountant" && <p className="mb-8 text-sm text-neutral-600">{t("Your daily report writes itself.")} {more("/team/day", t("See today's"))}</p>}
    </>
  );
}
