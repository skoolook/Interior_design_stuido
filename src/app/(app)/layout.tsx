import { brandStyle } from "@/lib/brand";
import Link from "next/link";
import { logout, selectStudio } from "@/app/actions/auth";
import { studioOf } from "@/lib/auth";
import { CHIPS } from "@/lib/ask";
import { isDemo } from "@/lib/demo-account";
import { SALES_DESK, SELLING_ROLES } from "@/lib/leads";
import { ROLE_LABELS, can } from "@/lib/roles";
import { team } from "@/lib/studio-data";
import { StudioMark, FitwiseMark } from "@/components/ui";
import { KeptForms } from "@/components/kept";
import { LanguageButton, SayIn } from "@/components/say";
import { ARABIC } from "@/lib/arabic";
import { tongue } from "@/lib/tongue";
import { AskAnywhere } from "./ask-anywhere";
import { Live } from "./live";
import { Nav, SearchButton, TabBar, type NavItem } from "./nav";
import { Search } from "./search";
import { ViewAs } from "./view-as";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { user, studio, role, studios } = await studioOf();
  const { lang, t } = await tongue();

  const sells = SALES_DESK.includes(role);
  // A shorter menu where a whole area isn't part of someone's work. Search still finds the pages.
  const skip = role === "accountant" ? ["/experience", "/design", "/catalogue", "/materials", "/market", "/leads"] : role === "buyer" ? ["/experience", "/leads"] : role === "project_manager" ? ["/experience"] : [];
  const items: NavItem[] =
    role === "partner"
      ? [{ href: "/referrals", label: "My referrals" }]
      : [
          { href: "/dashboard", label: "My day" },
          ...(can(role, "approve_spend") ? [{ href: "/overview", label: "Owner view" }] : []),
          { href: "/board", label: "Live board" },
          { href: "/tasks", label: "Tasks" },
          { href: "/messages", label: "Messages" },
          ...(role === "surveyor" ? [] : [{ href: "/leads", label: "Leads", group: "Sales" }]),
          ...(SALES_DESK.includes(role) ? [{ href: "/customers", label: "Customers", group: "Sales" }] : []),
          ...(can(role, "view_catalogue") ? [{ href: "/quotes", label: "Quotations", group: "Sales" }, { href: "/experience", label: "Experience centre", group: "Sales" }] : []),
          ...(can(role, "manage_team") ? [{ href: "/partners", label: "Partners", group: "Sales" }] : []),
          { href: "/design", label: "Approvals and files", group: "Design" },
          ...(can(role, "view_catalogue") ? [{ href: "/catalogue", label: "Catalogue", group: "Design" }, { href: "/materials", label: "Materials", group: "Design" }] : []),
          { href: "/projects", label: "Projects", group: "Delivery" },
          { href: "/site", label: "Site today", group: "Delivery" },
          ...(can(role, "view_procurement") ? [{ href: "/procurement", label: "Procurement", group: "Delivery" }] : []),
          ...(can(role, "receive_goods") || can(role, "manage_procurement") ? [{ href: "/logistics", label: "Trips and gates", group: "Delivery" }] : []),
          ...(can(role, "view_catalogue") ? [{ href: "/market", label: "Marketplace", group: "Delivery" }] : []),
          { href: "/spending", label: "Spending", group: "Studio" },
          ...(can(role, "manage_money") ? [{ href: "/accounts", label: "Accounts", group: "Studio" }] : []),
          { href: "/reports", label: "Reports", group: "Studio" },
          { href: "/team", label: "Team", group: "Studio" },
          ...(can(role, "manage_team") ? [{ href: "/automations", label: "Automations", group: "Studio" }] : []),
          ...(can(role, "manage_settings") ? [{ href: "/settings", label: "Studio settings", group: "Studio" }] : []),
          ...(user.isPlatformAdmin ? [{ href: "/admin", label: "Platform admin", group: "Studio" }] : []),
        ];
  const menu = items.filter((i) => !skip.includes(i.href));
  // What each role opens most, for the bar on phones.
  const first = role === "partner" ? ["/referrals"] : ["/dashboard", ...(sells ? ["/leads", "/quotes"] : role === "estimator" ? ["/quotes", "/catalogue"] : role === "designer" ? ["/leads", "/design"] : role === "buyer" ? ["/procurement", "/catalogue"] : role === "accountant" ? ["/accounts", "/projects"] : ["/site", "/tasks"])];
  const viewers = isDemo(user.email) ? await team(studio.id) : [];

  const pages = [
    ...items,
    { href: "/account", label: "My account: name, password, sign out everywhere" },
    ...(can(role, "manage_settings") ? [{ href: "/settings/backup", label: "Backup: save or restore a copy" }] : []),
    ...(can(role, "view_catalogue") ? [{ href: "/materials/prices", label: "UAE market prices" }, { href: "/experience/plan", label: "Plan a space" }, { href: "/experience/sets", label: "Ready sets" }, { href: "/experience/sets/space", label: "Join sets into a space" }] : []),
    ...(can(role, "manage_team") ? [{ href: "/team/departments", label: "Departments: what waits, and who does it" }, { href: "/automations/own", label: "Make your own automation" }, { href: "/automations/messages", label: "Ready messages" }, { href: "/automations/enquiries", label: "Enquiry page and visits" }] : []),
    ...(SALES_DESK.includes(role) ? [{ href: "/customers/calls", label: "My call list" }, { href: "/customers/funnel", label: "Sales funnel by kind of customer" }, { href: "/customers/forecast", label: "Sales forecast" }, { href: "/customers/partners", label: "Building managers, brokers and referrals" }] : []),
    ...(can(role, "manage_team") ? [{ href: "/customers/campaigns", label: "Campaigns and lead pages" }, { href: "/customers/plans", label: "Follow-up plans" }, { href: "/team/targets", label: "Sales targets and commission" }, { href: "/customers/reviews", label: "Client reviews" }] : []),
    ...(sells ? [{ href: "/leads/new", label: "Add lead" }] : []),
    ...(can(role, "receive_goods") || can(role, "manage_procurement") ? [{ href: "/logistics/passes", label: "Gate passes, in and out" }] : []),
    ...(can(role, "manage_procurement") ? [{ href: "/logistics/setup", label: "Trucks, workshop and gate papers" }] : []),
    ...(can(role, "view_procurement") ? [{ href: "/procurement/orders", label: "Purchase orders" }] : []),
    ...(can(role, "view_costs") ? [{ href: "/procurement/suppliers", label: "Suppliers" }, { href: "/procurement/invoices", label: "Invoices" }] : []),
    ...(can(role, "approve_spend") ? [{ href: "/sell", label: "My shop" }, { href: "/procurement/profit", label: "Profit" }] : []),
    ...(can(role, "manage_money") ? [{ href: "/accounts/audit", label: "Bill audit" }, { href: "/accounts/rewards", label: "Referral rewards" }] : []),
    ...(role !== "partner" ? [{ href: "/focus", label: "One by one: work through my day" }, { href: "/tasks/helpers", label: "Done for you: habits and tasks that come back" }, { href: "/team/day", label: "Daily report" }, { href: "/team/week", label: "Weekly report" }] : []),
    ...(can(role, "manage_team") || SELLING_ROLES.includes(role) ? [{ href: "/team/results", label: "Sales results" }] : []),
  ];

  return (
    <SayIn words={lang === "ar" ? ARABIC : null}>
    <div className="app flex min-h-screen" style={brandStyle(studio.brandColor, studio.name)}>
      <a href="#main" className="sr-only z-10 rounded-xl bg-white px-4 py-2 font-medium shadow focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        {t("Skip to content")}
      </a>
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-y-auto border-r border-black/5 bg-white/45 p-4 backdrop-blur-2xl md:flex print:hidden">
        <div className="px-1 pt-1">
          <div className="flex items-center gap-3">
            <StudioMark studio={studio} className="h-11 w-11 text-[15px]" />
            <span className="min-w-0"><span className="block truncate font-semibold tracking-tight">{studio.name}</span><span className="block truncate text-xs text-neutral-600" dir="auto">{t(ROLE_LABELS[role])}</span></span>
          </div>
          {studios.length > 1 && (
            <form action={selectStudio} className="mt-2 flex gap-1">
              <select
                name="studioId"
                defaultValue={studio.id}
                aria-label="Switch studio"
                className="min-w-0 flex-1 rounded border border-neutral-300 px-1.5 py-1 text-xs"
              >
                {studios.map((s) => (
                  <option key={s.studioId} value={s.studioId}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button className="rounded bg-neutral-100 px-2 text-xs font-medium hover:bg-neutral-200">Go</button>
            </form>
          )}
        </div>
        <div className="mt-4 flex-1 space-y-4">
          {role !== "partner" && <SearchButton />}
          <Nav items={menu} first={first} />
        </div>
        <div className="border-t border-neutral-200 pt-4">
          <p className="truncate px-2 text-sm font-medium">{user.name}</p>
          <p className="truncate px-2 text-xs text-neutral-500">{user.email}</p>
          <Link href="/account" className="mt-2 block rounded-xl px-2 py-1.5 text-sm text-neutral-600 hover:bg-neutral-100">{t("My account")}</Link>
          {role !== "partner" && <LanguageButton arabic={lang === "ar"} className="w-full rounded-xl px-2 py-1.5 text-left text-sm text-neutral-600 hover:bg-neutral-100" />}
          <form action={logout}>
            <button className="w-full rounded-xl px-2 py-1.5 text-left text-sm text-neutral-600 hover:bg-neutral-100">
              {t("Sign out")}
            </button>
          </form>
          <p className="mt-2 flex items-center gap-2 px-2 text-xs text-neutral-600"><FitwiseMark className="h-5 w-5" />Runs on Fitwise</p>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-black/5 bg-white/80 px-4 py-2.5 backdrop-blur-xl md:hidden">
          <span className="mr-24 flex min-w-0 items-center gap-2.5"><StudioMark studio={studio} className="h-9 w-9 text-[13px]" /><span className="truncate font-semibold tracking-tight">{studio.name}</span></span>
        </header>
        <main id="main" className="mx-auto max-w-6xl has-[.room-stage]:max-w-[110rem] px-4 pb-32 pt-8 md:px-10 md:py-12">
          {viewers.length > 1 && <ViewAs people={viewers} me={user.id} />}
          <KeptForms userId={`${user.id}:${studio.id}`}>{children}</KeptForms>
        </main>
      </div>
      <TabBar items={menu} first={first} search={role !== "partner"} arabic={lang === "ar"} />
      {role !== "partner" && (
        <>
          <Search pages={pages} adds={SALES_DESK.includes(role)} />
          <AskAnywhere chips={CHIPS[role] ?? []} />
          <Live />
        </>
      )}
    </div>
    </SayIn>
  );
}
