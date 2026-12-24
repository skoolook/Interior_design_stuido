import { logout, selectStudio } from "@/app/actions/auth";
import { requireStudio } from "@/lib/auth";
import { ROLE_LABELS, can } from "@/lib/roles";
import { Logo } from "@/components/ui";
import { Nav, type NavItem } from "./nav";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { user, studio, role, studios } = await requireStudio();

  const items: NavItem[] =
    role === "partner"
      ? [{ href: "/referrals", label: "My referrals" }]
      : [
          { href: "/dashboard", label: "Dashboard" },
          { href: "/leads", label: "Leads" },
          { href: "/surveys", label: "Site surveys", soon: "Wk 5" },
          { href: "/designs", label: "Designs", soon: "Wk 8" },
          { href: "/quotations", label: "Quotations", soon: "Wk 10" },
          ...(can(role, "view_procurement") ? [{ href: "/procurement", label: "Procurement" }] : []),
          { href: "/team", label: "Team" },
        ];
  if (can(role, "manage_team")) items.push({ href: "/partners", label: "Partners" });
  if (can(role, "manage_settings")) items.push({ href: "/settings", label: "Studio settings" });
  if (user.isPlatformAdmin) items.push({ href: "/admin", label: "Platform admin" });

  return (
    <div className="flex min-h-screen">
      <a href="#main" className="sr-only z-10 rounded-lg bg-white px-4 py-2 font-medium shadow focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Skip to content
      </a>
      <aside className="hidden w-64 shrink-0 flex-col border-r border-stone-200 bg-white p-4 md:flex">
        <Logo className="px-2" />
        <div className="mt-6 rounded-lg border border-stone-200 p-3">
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full" style={{ background: studio.brandColor }} />
            <span className="truncate text-sm font-semibold">{studio.name}</span>
          </div>
          <p className="mt-0.5 text-xs text-stone-500">{ROLE_LABELS[role]}</p>
          {studios.length > 1 && (
            <form action={selectStudio} className="mt-2 flex gap-1">
              <select
                name="studioId"
                defaultValue={studio.id}
                aria-label="Switch studio"
                className="min-w-0 flex-1 rounded border border-stone-300 px-1.5 py-1 text-xs"
              >
                {studios.map((s) => (
                  <option key={s.studioId} value={s.studioId}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button className="rounded bg-stone-100 px-2 text-xs font-medium hover:bg-stone-200">Go</button>
            </form>
          )}
        </div>
        <div className="mt-6 flex-1">
          <Nav items={items} />
        </div>
        <div className="border-t border-stone-200 pt-4">
          <p className="truncate px-2 text-sm font-medium">{user.name}</p>
          <p className="truncate px-2 text-xs text-stone-500">{user.email}</p>
          <form action={logout}>
            <button className="mt-2 w-full rounded-lg px-2 py-1.5 text-left text-sm text-stone-600 hover:bg-stone-100">
              Sign out
            </button>
          </form>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="flex items-center justify-between border-b border-stone-200 bg-white px-4 py-3 md:hidden">
          <Logo />
          <form action={logout}>
            <button className="text-sm text-stone-600">Sign out</button>
          </form>
        </header>
        <div className="border-b border-stone-200 bg-white px-4 py-2 md:hidden">
          <Nav items={items.filter((i) => !i.soon)} />
        </div>
        <main id="main" className="mx-auto max-w-6xl px-4 py-8 md:px-10">{children}</main>
      </div>
    </div>
  );
}
