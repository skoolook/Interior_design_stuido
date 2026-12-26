"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useRef } from "react";
import { logout } from "@/app/actions/auth";
import { LanguageButton, useSay } from "@/components/say";
import { cx } from "@/components/ui";
import { Icon, IconTile } from "./icons";
import { openSearch } from "./search";

export type NavItem = { href: string; label: string; group?: string };

const isAt = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/** A quiet dot while the next page is on its way. */
function Pending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden="true" className={cx("ml-auto h-1.5 w-1.5 rounded-full bg-current transition-opacity delay-100", pending ? "animate-pulse opacity-100" : "opacity-0")} />;
}

export function SearchButton() {
  const say = useSay();
  return (
    <button
      type="button"
      onClick={openSearch}
      className="press flex w-full items-center gap-3 rounded-xl bg-neutral-200/60 px-3 py-2 text-sm text-neutral-600 hover:bg-neutral-200"
    >
      <Icon name="search" className="h-[18px] w-[18px]" />
      {say("Search")}
      <kbd className="ml-auto font-sans text-xs">⌘K</kbd>
    </button>
  );
}

/** What this person opens most, and everything else behind one word. */
export function Nav({ items, first }: { items: NavItem[]; first: string[] }) {
  const say = useSay();
  const pathname = usePathname();
  const main = [...new Set([...first, "/tasks", "/messages"])].flatMap((href) => items.filter((i) => i.href === href));
  const few = items.length > main.length + 2;
  const rest = few ? items.filter((i) => !main.includes(i)) : [];
  const inRest = rest.some((i) => isAt(pathname, i.href));
  return (
    <nav aria-label="Main">
      <NavList items={few ? main : items} pathname={pathname} />
      {few && (
        <details key={String(inRest)} open={inRest} className="group mt-1">
          <summary className="press flex cursor-pointer list-none items-center gap-3 rounded-2xl px-2 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-200/70 [&::-webkit-details-marker]:hidden">
            <span className="grid h-7 w-7 place-items-center"><Icon name="more" className="h-5 w-5" /></span><span className="mr-auto">{say("Everything else")}</span>
          </summary>
          <NavList items={rest} pathname={pathname} grouped />
        </details>
      )}
    </nav>
  );
}
function NavList({ items, pathname, grouped = false }: { items: NavItem[]; pathname: string; grouped?: boolean }) {
  const say = useSay();
  return (
    <div className="space-y-0.5">
      {items.map((item, n) => {
        const active = isAt(pathname, item.href);
        return (
          <Fragment key={item.href}>
            {grouped && item.group && item.group !== items[n - 1]?.group && <p className="px-3 pb-1 pt-4 text-xs font-medium text-neutral-600">{say(item.group)}</p>}
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cx("group/item press flex items-center gap-3 rounded-2xl px-2 py-1.5 text-sm font-medium", active ? "bg-neutral-900 text-white shadow-card" : "text-neutral-700 hover:bg-neutral-200/70")}
            >
              <IconTile name={item.href} group={item.group} className="h-7 w-7 transition-[scale] duration-300 group-hover/item:scale-110" />
              {say(item.label)}
              <Pending />
            </Link>
          </Fragment>
        );
      })}
    </div>
  );
}

/** The bar at the bottom of the screen on phones. */
export function TabBar({ items, first, search, arabic }: { items: NavItem[]; first: string[]; search: boolean; arabic: boolean }) {
  const say = useSay();
  const pathname = usePathname();
  const more = useRef<HTMLElement>(null);
  const main = first.flatMap((href) => items.filter((i) => i.href === href));
  const rest = items.filter((i) => !main.includes(i));
  const tab = "press flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-[1.4rem] pb-1.5 pt-2 text-[11px] font-medium";
  return (
    <>
      <nav
        aria-label="Tabs"
        className="glass fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 flex rounded-[1.75rem] px-1.5 py-1 md:hidden print:hidden"
      >
        {main.map((i) => {
          const active = isAt(pathname, i.href);
          return (
            <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined} className={cx(tab, active ? "bg-neutral-900 text-white" : "text-neutral-600")}>
              <Icon name={i.href} className={cx("h-6 w-6", active && "[stroke-width:2.2]")} />
                {say(i.label)}
            </Link>
          );
        })}
        {search && (
          <button type="button" onClick={openSearch} className={cx(tab, "text-neutral-600")}>
            <Icon name="search" className="h-6 w-6" />
            {say("Search")}
          </button>
        )}
        <button type="button" popoverTarget="more" className={cx(tab, rest.some((i) => isAt(pathname, i.href)) ? "bg-neutral-900 text-white" : "text-neutral-600")}>
          <Icon name="more" className="h-6 w-6" />
          {say("More")}
        </button>
      </nav>
      <nav
        aria-label="More"
        ref={more}
        id="more"
        popover="auto"
        className="sheet fixed inset-x-3 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] top-auto m-0 max-h-[70dvh] w-auto overflow-y-auto overscroll-contain rounded-3xl border border-black/10 bg-white p-3 text-neutral-900 shadow-2xl md:hidden"
      >
        {rest.map((i, n) => (
          <Fragment key={i.href}>
          {i.group && i.group !== rest[n - 1]?.group && <p className="px-3 pb-1 pt-3 text-xs font-medium text-neutral-600">{say(i.group)}</p>}
          <Link
            href={i.href}
            onClick={() => more.current?.hidePopover()}
            className="flex items-center gap-3 rounded-xl px-3 py-3 font-medium active:bg-neutral-100"
          >
            <IconTile name={i.href} group={i.group} className="h-9 w-9" />
            {say(i.label)}
          </Link>
          </Fragment>
        ))}
        {search && <LanguageButton arabic={arabic} className="w-full rounded-xl px-3 py-3 text-left font-medium active:bg-neutral-100" />}
        <Link href="/account" onClick={() => more.current?.hidePopover()} className="block rounded-xl px-3 py-3 font-medium text-neutral-600 active:bg-neutral-100">{say("My account")}</Link>
        <form action={logout}>
          <button className="w-full rounded-xl px-3 py-3 text-left font-medium text-neutral-600 active:bg-neutral-100">{say("Sign out")}</button>
        </form>
      </nav>
    </>
  );
}
