import Link from "next/link";
import { and, eq, gt, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { invitations, leads, memberships, products, suppliers, users } from "@/db/schema";
import type { StudioContext } from "@/lib/auth";
import { daysBetween, today } from "@/lib/procurement";
import type { Tongue } from "@/lib/say";
import { cx } from "@/components/ui";

const DAYS = 45;

/** The first steps of a new studio, ticked off by what is really there. It goes away once they are done. */
export async function Setup({ ctx, speaks: { t } }: { ctx: StudioContext; speaks: Tongue }) {
  const { studio } = ctx;
  if (daysBetween(today(studio.createdAt), today()) > DAYS) return null;
  const s = studio.id;
  const some = (q: { limit: (n: number) => PromiseLike<unknown[]> }) => q.limit(1).then((r) => r.length > 0);
  const one = { one: sql`1` };
  const [people, invited, stock, vendors, lead, code] = await Promise.all([
    some(db.select(one).from(memberships).where(and(eq(memberships.studioId, s), ne(memberships.userId, ctx.user.id))).$dynamic()),
    some(db.select(one).from(invitations).where(and(eq(invitations.studioId, s), isNull(invitations.acceptedAt), gt(invitations.expiresAt, new Date()))).$dynamic()),
    some(db.select(one).from(products).where(eq(products.studioId, s)).$dynamic()),
    some(db.select(one).from(suppliers).where(eq(suppliers.studioId, s)).$dynamic()),
    some(db.select(one).from(leads).where(eq(leads.studioId, s)).$dynamic()),
    some(db.select(one).from(users).where(and(eq(users.id, ctx.user.id), isNotNull(users.recoveryHash))).$dynamic()),
  ]);
  const steps = [
    { done: code, href: "/account", title: "Make your recovery code", what: "Nobody else can open your account. If you forget your password, this code is your way back in." },
    { done: !!studio.address, href: "/settings", title: "Add your studio's details", what: "Address, tax number, colour, margin and payment terms. They go on every quotation and invoice." },
    { done: stock, href: "/catalogue", title: "Fill the catalogue", what: "Add the ready library in one tap, or bring your own list from a spreadsheet." },
    { done: people || invited, href: "/team", title: "Invite your team", what: "Each role sees its own day. Work alone? Skip this, everything comes to you." },
    { done: vendors, href: "/procurement/suppliers", title: "Add a supplier", what: "They can confirm stock and prices from a private page." },
    { done: lead, href: "/leads/new", title: "Add your first lead", what: "It is scored, given to a salesperson and followed up by itself." },
  ];
  const done = steps.filter((x) => x.done).length;
  if (done === steps.length) return null;
  const next = steps.findIndex((x) => !x.done);
  return (
    <section aria-labelledby="setup" className="mb-8 overflow-hidden rounded-3xl bg-neutral-900 text-white shadow-card">
      <div className="p-6 sm:p-8">
        <p className="text-neutral-300">{t("{n} of {m} done", { n: done, m: steps.length })}</p>
        <h2 id="setup" className="mt-1 text-3xl font-semibold tracking-tight">{t("Set up {name}", { name: studio.name })}</h2>
        <span aria-hidden className="mt-5 block h-1.5 rounded-full bg-white/20"><span className="block h-1.5 rounded-full bg-white" style={{ width: `${(done / steps.length) * 100}%` }} /></span>
      </div>
      <ol className="divide-y divide-white/10 border-t border-white/10">
        {steps.map((x, n) => (
          <li key={x.href}>
            <Link href={x.href} className={cx("flex items-center gap-4 px-6 py-4 transition-colors hover:bg-white/5 sm:px-8", x.done && "text-neutral-300")}>
              <span aria-hidden className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-semibold", x.done ? "bg-white/20" : n === next ? "bg-white text-neutral-900" : "border border-white/40")}>{x.done ? "✓" : n + 1}</span>
              <span className="min-w-0">
                <span className="block font-medium">{t(x.title)}{x.done && <span className="sr-only"> ({t("Done")})</span>}</span>
                {!x.done && <span className="block text-sm text-neutral-300">{t(x.what)}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
