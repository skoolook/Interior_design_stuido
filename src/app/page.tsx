import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { demoOn } from "@/lib/demo-account";
import { DemoButton } from "@/components/demo-button";
import { Room } from "@/components/room";
import { Logo, cx } from "@/components/ui";

const flow = [
  ["Site survey", "A mobile checklist that won't let a survey through with missing photos or unverified measurements."],
  ["Design", "Two to three options within budget, using materials you can actually buy in the UAE."],
  ["Quotation", "Itemised, negotiable quotes with optional lines, risk allowances and margin protection."],
  ["Proposal", "Branded proposals in English or Arabic that clients comment on and approve online."],
];

const dark = "press inline-block rounded-full bg-neutral-900 px-6 py-3 font-medium text-white hover:bg-neutral-700";

export default async function Home() {
  if (await getCurrentUser()) redirect("/dashboard");
  return (
    <div className="bg-white">
      <header className="sticky top-0 z-10 border-b border-black/5 bg-white/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
          <Logo />
          <nav aria-label="Account" className="flex items-center gap-1 text-sm">
            <Link href="/market" className="press rounded-full px-4 py-2 font-medium text-neutral-700 hover:bg-neutral-100">Marketplace</Link>
            <Link href="/login" className="press rounded-full px-4 py-2 font-medium text-neutral-700 hover:bg-neutral-100">Sign in</Link>
            <Link href="/signup" className="press rounded-full bg-neutral-900 px-4 py-2 font-medium text-white hover:bg-neutral-700">
              Start free
            </Link>
          </nav>
        </div>
      </header>

      <main className="rise mx-auto max-w-6xl px-6">
        <section className="pb-20 pt-16 text-center sm:pt-24">
          <h1 className="mx-auto max-w-4xl text-balance text-5xl font-semibold leading-[1.05] tracking-tight text-neutral-900 sm:text-7xl">
            Your studio, beautifully in order.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-balance text-xl text-neutral-600">
            Fitwise runs the back office for interior design and fit-out studios in the UAE, from the first lead to the paid supplier.
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <Link href="/signup" className={dark}>Create your studio</Link>
            {demoOn() ? <DemoButton className="px-6 py-3 text-base" /> : <Link href="/login" className="link">Sign in</Link>}
          </div>
          <div className="mt-10 sm:mt-14"><Room /></div>
        </section>

        <section aria-label="What you can use today" className="grid gap-4 md:grid-cols-6">
          <Tile className="bg-neutral-900 text-white md:col-span-4" title="Profit, before it's too late." text="See where every job's margin is heading while you can still change it." muted="text-neutral-300">
            <dl className="mt-10 space-y-5" aria-label="Example margins">
              {[["Villa", 31], ["Office", 24], ["Apartment", 12]].map(([name, pct]) => (
                <div key={name} className="flex items-center gap-4 text-sm">
                  <dt className="w-24 text-neutral-300">{name}</dt>
                  <dd className="flex flex-1 items-center gap-4">
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/15">
                      <span className="block h-full rounded-full bg-white" style={{ width: `${Number(pct) * 3}%` }} />
                    </span>
                    <span className="w-10 text-right font-semibold tabular-nums">{pct}%</span>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 text-xs text-neutral-300">Example figures</p>
          </Tile>
          <Tile className="bg-neutral-100 md:col-span-2" title="Leads, ranked." text="Every lead is scored and assigned the moment it arrives, so the best jobs get a call first.">
            <ol className="mt-8 space-y-2" aria-label="Example ranking">
              {[["Villa, Al Barari", 95], ["Office, Business Bay", 84], ["Café, JLT", 75]].map(([name, score]) => (
                <li key={name} className="flex items-center justify-between rounded-xl bg-white px-4 py-3 text-sm shadow-card">
                  {name} <span className="font-semibold tabular-nums">{score}</span>
                </li>
              ))}
            </ol>
          </Tile>
          <Tile className="bg-neutral-100 md:col-span-2" finish="clay" title="Suppliers, one link away." text="They quote and confirm orders from a private link. No account needed." />
          <Tile className="bg-neutral-100 md:col-span-2" finish="marble" title="Every bill, audited." text="Duplicates, wrong VAT and goods that never arrived are caught before you pay." />
          <Tile className="bg-neutral-100 md:col-span-2" finish="oak" title="Deliveries, checked in." text="Site staff accept or reject goods on their phone, without seeing prices." />
          <Tile className="bg-neutral-100 md:col-span-6" title="Your customers, by kind." text="Bring in your own contacts, share them out to the team, and see for villas, restaurants or offices where leads are won and where they are lost. Each kind of customer has its own questions, follow-ups and targets." />
          <Tile className="bg-neutral-100 md:col-span-6" title="One marketplace for the whole fit-out." text="Shops from across the GCC sell furniture, finishes and services in one basket. Studios put any product straight into a quotation or a 3D room.">
            <div className="mt-6 flex flex-wrap gap-4 text-sm"><Link href="/market" className={dark}>Shop the marketplace</Link><Link href="/sell" className="press inline-block rounded-full border border-neutral-300 bg-white px-6 py-3 font-medium hover:bg-neutral-50">Sell on it</Link></div>
          </Tile>
        </section>

        <section className="py-24">
          <h2 className="text-3xl font-semibold tracking-tight">From tape measure to signature</h2>
          <div className="mt-8 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
            {flow.map(([title, text]) => (
              <div key={title} className="border-t border-neutral-300 pt-4">
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-2 text-sm text-neutral-600">{text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

function Tile({ title, text, className, muted = "text-neutral-600", finish, children }: { title: string; text: string; className: string; muted?: string; finish?: string; children?: React.ReactNode }) {
  return (
    <div className={cx("overflow-hidden rounded-3xl p-8 sm:p-10", className)}>
      {finish && <span aria-hidden className={`mat mat-${finish} -mx-8 -mt-8 mb-8 block h-28 sm:-mx-10 sm:-mt-10`} />}
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      <p className={cx("mt-3 max-w-md", muted)}>{text}</p>
      {children}
    </div>
  );
}
