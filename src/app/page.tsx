import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { Logo } from "@/components/ui";

const steps = [
  ["Leads", "Capture leads from your own channels and referral partners, scored so the best jobs rise to the top."],
  ["Site survey", "A mobile checklist that won't let a survey through with missing photos or unverified measurements."],
  ["Design", "Two to three options within budget, using materials you can actually buy in the UAE."],
  ["Quotation", "Itemised, negotiable quotes with optional lines, risk allowances and margin protection."],
  ["Proposal", "Branded proposals in English or Arabic that clients comment on and approve online."],
];

export default async function Home() {
  if (await getCurrentUser()) redirect("/dashboard");
  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <header className="flex items-center justify-between">
        <Logo />
        <nav className="flex gap-3 text-sm">
          <Link href="/login" className="rounded-lg px-4 py-2 font-medium text-stone-700 hover:bg-stone-100">
            Sign in
          </Link>
          <Link href="/signup" className="rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800">
            Create your studio
          </Link>
        </nav>
      </header>

      <section className="py-20">
        <p className="text-sm font-medium uppercase tracking-wider text-teal-700">For interior design &amp; fit-out studios in the UAE</p>
        <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight text-stone-900 sm:text-5xl">
          Run your studio like the big design-and-build brands.
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-stone-600">
          Fitwise handles the back office, from first lead to approved quotation, so your team can focus on clients and delivery.
        </p>
        <Link href="/signup" className="mt-8 inline-block rounded-lg bg-teal-700 px-6 py-3 font-medium text-white hover:bg-teal-800">
          Start free
        </Link>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {steps.map(([title, text], i) => (
          <div key={title} className="rounded-xl border border-stone-200 bg-white p-5">
            <p className="text-xs font-medium text-stone-500">Step {i + 1}</p>
            <h2 className="mt-1 font-semibold">{title}</h2>
            <p className="mt-2 text-sm text-stone-600">{text}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
