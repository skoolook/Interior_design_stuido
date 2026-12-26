import Link from "next/link";
import type { Role } from "@/db/schema";
import type { Say } from "@/lib/say";
import { IconTile } from "../icons";

type Door = [href: string, icon: string, group: string, title: string, text: string];
const D = {
  lead: ["/leads/new", "/leads", "Sales", "Add a lead", "Someone just called"],
  calls: ["/customers/calls", "/customers", "Sales", "My call list", "One name at a time"],
  plan: ["/experience/plan", "/experience", "Sales", "Plan a space", "From size to 3D"],
  show: ["/experience", "/materials", "Sales", "Show a room", "Change finishes live"],
  allies: ["/customers/partners", "/partners", "Sales", "Be recommended", "Partners and friends"],
  forecast: ["/customers/forecast", "/overview", "Studio", "Forecast", "What comes in"],
  library: ["/catalogue", "/catalogue", "Design", "Library", "Furniture and prices"],
  materials: ["/materials", "/materials", "Design", "Materials", "Finishes and samples"],
  papers: ["/design", "/design", "Design", "Approvals", "Papers for each job"],
  quotes: ["/quotes", "/quotes", "Sales", "Quotations", "Price and send"],
  site: ["/site", "/site", "Delivery", "Site today", "Reports and snags"],
  jobs: ["/projects", "/projects", "Delivery", "Projects", "Where each job is"],
  buy: ["/procurement", "/procurement", "Delivery", "Procurement", "Order and receive"],
  market: ["/market", "/market", "Delivery", "Marketplace", "Compare vendors"],
  money: ["/accounts", "/accounts", "Studio", "Accounts", "Money in and out"],
  audit: ["/accounts/audit", "/tasks", "Studio", "Bill audit", "Find what is wrong"],
  day: ["/team/day", "/team", "Studio", "My report", "How the day went"],
} satisfies Record<string, Door>;
const FOR: Partial<Record<Role, (keyof typeof D)[]>> = {
  owner: ["forecast", "lead", "plan", "allies"], sales_manager: ["forecast", "lead", "plan", "allies"], salesperson: ["calls", "lead", "plan", "show"], sales_coordinator: ["lead", "quotes", "plan", "allies"],
  designer: ["plan", "library", "materials", "papers"], estimator: ["quotes", "library", "materials", "market"], buyer: ["buy", "market", "library", "jobs"], project_manager: ["site", "jobs", "buy", "papers"], surveyor: ["site", "jobs", "day"], accountant: ["money", "audit", "jobs", "day"],
};

/** What this person opens most, one tap away. */
export function Doors({ role, t }: { role: Role; t: Say }) {
  return (
    <nav aria-label={t("Go to")} className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {(FOR[role] ?? []).map((k) => {
        const [href, icon, group, title, text] = D[k];
        return (
          <Link key={k} href={href} className="group lift relative flex items-center gap-3 overflow-hidden rounded-3xl border border-black/5 bg-white p-3.5 shadow-card sm:gap-4 sm:p-4">
            <IconTile name={icon} group={group} className="h-11 w-11 transition-[scale,rotate] duration-300 group-hover:-rotate-6 group-hover:scale-110 sm:h-14 sm:w-14" />
            <span className="min-w-0"><span className="block text-[15px] font-semibold leading-tight tracking-tight sm:text-base">{t(title)}</span><span className="mt-0.5 hidden text-sm leading-tight text-neutral-600 sm:block">{t(text)}</span></span>
          </Link>
        );
      })}
    </nav>
  );
}
