import type { Metadata } from "next";
import Link from "next/link";
import { requireStudio } from "@/lib/auth";
import { can } from "@/lib/roles";
import { Alert, Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Dashboard" };

const roadmap = [
  { week: "Week 2–3", title: "Leads and CRM", text: "Pipeline board, lead scoring, assignment and the partner portal." },
  { week: "Week 4", title: "AI sales assistant", text: "Live question guide and client profile, including taste inputs and competitors." },
  { week: "Week 5–6", title: "Site survey app", text: "Photo checklist, double-checked measurements, authority and logistics." },
  { week: "Week 7", title: "Rate library", text: "Import past quotations from PDF and Excel." },
  { week: "Week 8–9", title: "Design options", text: "Two to three options with layouts, renders and materials." },
  { week: "Week 10–11", title: "Quotation and proposal", text: "Negotiable quotes and proposals with client comments and approval." },
];

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const { user, studio, role } = await requireStudio();
  const { denied } = await searchParams;
  return (
    <>
      <PageHeader title={`Welcome, ${user.name.split(" ")[0]}`} description={`You're working in ${studio.name}.`} />
      {denied && (
        <div className="mb-6">
          <Alert kind="error">Your role doesn&apos;t have access to that page.</Alert>
        </div>
      )}

      {can(role, "manage_team") && (
        <Card className="mb-8 border-teal-200 bg-teal-50/50">
          <h2 className="font-semibold">Set up your studio</h2>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-stone-700">
            <li>
              <Link href="/team" className="font-medium text-teal-700 hover:underline">
                Invite your team
              </Link>{" "}
              — salespeople, surveyors, designers, estimators and partners.
            </li>
            {can(role, "manage_settings") && (
              <li>
                <Link href="/settings" className="font-medium text-teal-700 hover:underline">
                  Add your branding and minimum margin
                </Link>{" "}
                — used on every quotation and proposal.
              </li>
            )}
          </ol>
        </Card>
      )}

      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-stone-500">Coming next</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {roadmap.map((r) => (
          <Card key={r.title} className="p-5">
            <p className="text-xs font-medium text-teal-700">{r.week}</p>
            <h3 className="mt-1 font-semibold">{r.title}</h3>
            <p className="mt-2 text-sm text-stone-600">{r.text}</p>
          </Card>
        ))}
      </div>
    </>
  );
}
