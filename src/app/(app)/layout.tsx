import { logout, selectStudio } from "@/app/actions/auth";
import { requireStudio } from "@/lib/auth";
import { SELLING_ROLES } from "@/lib/leads";
import { ROLE_LABELS, can } from "@/lib/roles";
import { Logo } from "@/components/ui";
import { Live } from "./live";
import { Nav, SearchButton, TabBar, type NavItem } from "./nav";
import { Search } from "./search";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { user, studio, role, studios } = await requireStudio();

  const items: NavItem[] =
    role === "partner"
      ? [{ href: "/referrals", label: "My referrals" }]
      : [
          { href: "/dashboard", label: "Dashboard" },
          ...(can(role, "approve_spend") ? [{ href: "/overview", label: "Owner view" }] : []),
          ...(role === "surveyor" ? [] : [{ href: "/leads", label: "Leads" }]),
          ...(can(role, "view_catalogue") ? [{ href: "/quotes", label: "Quotations" }] : []),
          { href: "/tasks", label: "Tasks" },
          { href: "/projects", label: "Projects" },
          { href: "/design", label: "Approvals and files" },
          ...(can(role, "view_catalogue") ? [{ href: "/experience", label: "Experience centre" }, { href: "/catalogue", label: "Catalogue" }, { href: "/materials", label: "Materials" }, { href: "/market", label: "Marketplace" }] : []),
          ...(can(role, "view_procurement") ? [{ href: "/procurement", label: "Procurement" }] : []),
          ...(can(role, "approve_spend") ? [{ href: "/accounts", label: "Accounts" }] : []),
          { href: "/team", label: "Team" },
        ];
  if (can(role, "manage_team")) items.push({ href: "/partners", label: "Partners" });
  if (can(role, "manage_settings")) items.push({ href: "/settings", label: "Studio settings" });
  if (user.isPlatformAdmin) items.push({ href: "/admin", label: "Platform admin" });

  const pages = [
    ...items,
    ...(SELLING_ROLES.includes(role) ? [{ href: "/leads/new", label: "Add lead" }] : []),
    ...(can(role, "view_procurement") ? [{ href: "/procurement/orders", label: "Purchase orders" }] : []),
    ...(can(role, "view_costs") ? [{ href: "/procurement/suppliers", label: "Suppliers" }, { href: "/procurement/invoices", label: "Invoices" }] : []),
    ...(can(role, "approve_spend") ? [{ href: "/sell", label: "My shop" }, { href: "/procurement/profit", label: "Profit" }, { href: "/accounts/audit", label: "Bill audit" }] : []),
  ];

  return (
    <div className="flex min-h-screen">
      <a href="#main" className="sr-only z-10 rounded-xl bg-white px-4 py-2 font-medium shadow focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-y-auto border-r border-black/5 bg-white/70 p-4 md:flex">
        <Logo className="px-2 pt-1" />
        <div className="mt-6 rounded-xl bg-neutral-100 p-3">
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full" style={{ background: studio.brandColor }} />
            <span className="truncate text-sm font-semibold">{studio.name}</span>
          </div>
          <p className="mt-0.5 text-xs text-neutral-500">{ROLE_LABELS[role]}</p>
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
          <Nav items={items} />
        </div>
        <div className="border-t border-neutral-200 pt-4">
          <p className="truncate px-2 text-sm font-medium">{user.name}</p>
          <p className="truncate px-2 text-xs text-neutral-500">{user.email}</p>
          <form action={logout}>
            <button className="mt-2 w-full rounded-xl px-2 py-1.5 text-left text-sm text-neutral-600 hover:bg-neutral-100">
              Sign out
            </button>
          </form>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-black/5 bg-white/80 px-4 py-2.5 backdrop-blur-xl md:hidden">
          <Logo />
          <span className="mr-12 max-w-[40%] truncate text-sm text-neutral-600">{studio.name}</span>
        </header>
        <main id="main" className="mx-auto max-w-6xl has-[.room-stage]:max-w-[110rem] px-4 pb-32 pt-8 md:px-10 md:py-12">{children}</main>
      </div>
      <TabBar items={items} search={role !== "partner"} />
      {role !== "partner" && (
        <>
          <Search pages={pages} />
          <Live />
        </>
      )}
    </div>
  );
}
