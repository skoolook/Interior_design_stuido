import Link from "next/link";
import type { Role } from "@/db/schema";
import type { toCollect } from "@/lib/client-money";
import { DESKS, daysHeld, isStuck, type Desk } from "@/lib/flow";
import { SELLING_ROLES } from "@/lib/leads";
import { addDays, dayText, moneyShort, plural } from "@/lib/procurement";
import type { OrderRow } from "@/lib/procurement-data";
import { QUOTE_STATUS_LABEL } from "@/lib/quotes";
import type { JobRow, QuoteRow } from "@/lib/studio-data";
import type { BoardRow, Seller } from "@/lib/team-data";
import { Card, cx } from "@/components/ui";
import { Tag } from "../leads/badges";
import { Empty, Section, linkClass } from "../procurement/parts";
import { HealthTag, ProgressBar } from "../projects/parts";
import { TargetBar } from "../team/target";

type Props = { role: Role; userId: string; moves: BoardRow[]; quotes: QuoteRow[]; jobs: JobRow[]; orders: OrderRow[]; people: Seller[]; collect: Awaited<ReturnType<typeof toCollect>> | null; today: string };
const more = (href: string, label: string) => <Link className={`${linkClass} text-sm`} href={href}>{label}</Link>;
const row = "flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-neutral-50";

function Rows({ items, empty }: { items: { key: string; href: string; title: string; detail: string; tag: string; hot?: boolean }[]; empty: string }) {
  if (!items.length) return <Empty>{empty}</Empty>;
  return (
    <ul className="divide-y divide-neutral-100 text-sm">
      {items.slice(0, 6).map((i) => (
        <li key={i.key}>
          <Link href={i.href} className={row}>
            <span className="min-w-0"><span className="block truncate font-medium">{i.title}</span><span className="block truncate text-neutral-600">{i.detail}</span></span>
            <span className="shrink-0 whitespace-nowrap"><Tag tone={i.hot ? "red" : "quiet"}>{i.tag}</Tag></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** What each role looks at after their list: the part of the studio they carry. */
export function RolePanels({ role, userId, moves, quotes, jobs, orders, people, collect, today }: Props) {
  const manager = role === "owner" || role === "sales_manager";
  const me = people.find((p) => p.id === userId);
  const now = new Date();
  const held = (list: BoardRow[]) =>
    list
      .sort((a, b) => a.move.since.getTime() - b.move.since.getTime())
      .map((r) => ({ key: r.id, href: r.href, title: r.title, detail: [r.move.what, r.move.who].filter(Boolean).join(" · "), tag: plural(daysHeld(r.move, now), "day"), hot: isStuck(r.move, now) }));
  const at = (desk: Desk) => moves.filter((r) => r.move.desk === desk);
  const stuck = moves.filter((r) => isStuck(r.move, now));
  const live = jobs.filter((j) => j.health?.state !== "done");
  const toPrice = quotes.filter((q) => (q.status === "requested" || q.status === "pricing") && (!q.estimatorId || q.estimatorId === userId));
  const coming = orders.filter((o) => (o.status === "sent" || o.status === "approved") && o.delivery !== "full").sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));

  return (
    <>
      {role === "salesperson" && me && (
        <Card className="mb-8">
          <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold tracking-tight">Your month</h2>{more("/team/results", "My results")}</div>
          <TargetBar wonAed={me.wonAed} targetAed={me.targetAed} />
          <p className="mt-4 text-sm text-neutral-600">{plural(me.quotes, "quotation")} sent, {plural(me.talks, "call or visit", "calls and visits")} logged, {plural(me.wonCount, "job")} won.</p>
          {me.goal.toCall > 0 && <p className="mt-4"><Link href="/customers/calls" className="press inline-block rounded-full bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white">Call {me.goal.toCall} {me.goal.toCall === 1 ? "person" : "people"} on your list</Link></p>}
        </Card>
      )}

      {(manager || role === "sales_coordinator") && moves.length > 0 && (
        <section className="mb-8" aria-labelledby="desks">
          <div className="mb-3 flex items-end justify-between"><h2 id="desks" className="text-lg font-semibold tracking-tight">Whose move it is</h2>{more("/board", "Live board")}</div>
          <ul className="grid grid-cols-4 gap-2 sm:grid-cols-7 sm:gap-3">
            {(Object.keys(DESKS) as Desk[]).map((d) => {
              const late = at(d).filter((r) => isStuck(r.move, now)).length;
              return (
                <li key={d}>
                  <Link href={`/board#${d}`} className={cx("lift block rounded-2xl border border-black/5 p-3 shadow-card sm:p-4", late ? "bg-neutral-900 text-white" : "bg-white")}>
                    <span className="block text-2xl font-semibold tracking-tight tabular-nums">{at(d).length}</span>
                    <span className={cx("block truncate text-xs sm:text-sm", late ? "text-neutral-300" : "text-neutral-600")}>{DESKS[d]}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {stuck.length > 0 && <div className="mt-4"><Section title="Waiting too long"><Rows items={held(stuck)} empty="" /></Section></div>}
        </section>
      )}

      {manager && people.some((p) => p.role === "salesperson") && (
        <Section title="Sales team this month" aside={more("/team/results", "All results")}>
          <ul className="grid gap-x-10 gap-y-6 p-5 sm:grid-cols-2">
            {people.filter((p) => p.role === "salesperson").map((p) => <li key={p.id}><p className="mb-1 text-sm font-medium">{p.name}</p><TargetBar wonAed={p.wonAed} targetAed={p.targetAed} /></li>)}
          </ul>
        </Section>
      )}

      {role === "estimator" && (
        <Section title="To price" aside={more("/quotes", "All quotations")}>
          <Rows
            empty="Nothing to price right now."
            items={toPrice.sort((a, b) => (a.neededOn ?? "9999").localeCompare(b.neededOn ?? "9999")).map((q) => ({ key: q.id, href: `/quotes/${q.id}`, title: `${q.number}, ${q.title}`, detail: `${QUOTE_STATUS_LABEL[q.status]} · for ${q.owner ?? "sales"}`, tag: q.neededOn ? `Needed ${dayText(q.neededOn)}` : "No date", hot: !!q.neededOn && q.neededOn <= today }))}
          />
        </Section>
      )}

      {role === "designer" && <Section title="Layouts to make" aside={more("/experience", "Experience centre")}><Rows items={held(at("design"))} empty="No leads are waiting for a layout." /></Section>}

      {role === "buyer" && (
        <Section title="On its way" aside={more("/procurement/orders", "All orders")}>
          <Rows empty="No open orders." items={coming.map((o) => ({ key: o.id, href: `/procurement/orders/${o.id}`, title: `${o.number}, ${o.supplier}`, detail: o.job ?? "", tag: o.due ? `Due ${dayText(o.due)}` : "No date", hot: !!o.due && o.due < today }))} />
        </Section>
      )}

      {["project_manager", "surveyor", "designer", "buyer"].includes(role) && live.length > 0 && (
        <Section title="Jobs on site" aside={more("/projects", "All projects")}>
          <ul className="divide-y divide-neutral-100 text-sm">
            {live.slice(0, 6).map((j) => (
              <li key={j.id}>
                <Link href={`/projects/${j.id}`} className="block px-5 py-4 transition-colors hover:bg-neutral-50">
                  <span className="mb-2 flex items-center justify-between gap-4"><span className="min-w-0 truncate font-medium">{j.title}</span><HealthTag health={j.health} /></span>
                  {j.health && <ProgressBar health={j.health} />}
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {role === "accountant" && collect && (
        <Section title="Coming in" aside={more("/accounts", "Accounts")}>
          <Rows empty="No client payments are open." items={collect.rows.map((p) => ({ key: p.id, href: `/projects/${p.leadId}#payments`, title: `${p.client}, ${p.name}`, detail: `${moneyShort(p.grossFils)}${p.invoiceNo ? ` · ${p.invoiceNo}` : p.dueOn <= addDays(today, 5) ? " · to invoice" : ""}`, tag: `Due ${dayText(p.dueOn)}`, hot: p.dueOn < today }))} />
        </Section>
      )}
      {!SELLING_ROLES.includes(role) && role !== "sales_coordinator" && role !== "accountant" && <p className="mb-8 text-sm text-neutral-600">Your daily report writes itself. {more("/team/day", "See today's")}</p>}
    </>
  );
}
