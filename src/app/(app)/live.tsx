"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { readNotifications } from "@/app/actions/studio";
import { timeAgo } from "@/lib/leads";
import type { Pulse } from "@/lib/studio-data";
import { agoAr } from "@/lib/say";
import { useArabic, useSay } from "@/components/say";
import { cx } from "@/components/ui";

const EVERY = 10_000;
/** A page that nobody has touched for a while asks less often, and so does one that hears the server is busy. */
const QUIET_AFTER = 3 * 60_000, SLOW = 30_000;

/**
 * Keeps the page current. About every ten seconds it asks whether anything in the
 * studio changed; if so the page refreshes in place, keeping what is being typed.
 * It rests while the tab is hidden.
 */
export function Live() {
  const router = useRouter();
  const t = useSay(), arabic = useArabic();
  const around = arabic ? ({ lang: "ar", dir: "rtl" } as const) : {};
  // One thing at a time: there, news waits in the bell.
  const quiet = usePathname() === "/focus";
  const [data, setData] = useState<Pulse | null>(null);
  const [toasts, setToasts] = useState<Pulse["items"]>([]);
  const panel = useRef<HTMLDivElement>(null);
  const seen = useRef<{ stamp: string; ids: Set<string> } | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false, touched = Date.now(), busy = false;
    const touch = () => { touched = Date.now(); };
    async function check() {
      clearTimeout(timer);
      if (document.visibilityState === "visible") {
        try {
          const res = await fetch("/api/pulse");
          if (res.redirected) return; // Signed out.
          busy = res.status === 503;
          if (res.ok && !stopped) {
            const next: Pulse = await res.json();
            const last = seen.current;
            if (last && last.stamp !== next.stamp) router.refresh();
            const fresh = last ? next.items.filter((i) => !i.read && !last.ids.has(i.id)) : [];
            if (fresh.length) setToasts((t) => [...fresh, ...t].slice(0, 3));
            seen.current = { stamp: next.stamp, ids: new Set(next.items.map((i) => i.id)) };
            setData(next);
          }
        } catch {
          // Offline for a moment: the next round tries again.
        }
      }
      // Not all at the same moment: after an update or a cut line, every open page would come back together.
      if (!stopped) timer = setTimeout(check, (busy || Date.now() - touched > QUIET_AFTER ? SLOW : EVERY) * (0.85 + Math.random() * 0.3));
    }
    const wake = () => document.visibilityState === "visible" && void check();
    void check();
    document.addEventListener("visibilitychange", wake);
    const signs = ["pointerdown", "keydown", "scroll"] as const;
    for (const e of signs) addEventListener(e, touch, { passive: true, capture: true });
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      for (const e of signs) removeEventListener(e, touch, { capture: true });
    };
  }, [router]);

  useEffect(() => {
    if (toasts.length === 0) return;
    const gone = setTimeout(() => setToasts((x) => x.slice(0, -1)), 8_000);
    return () => clearTimeout(gone);
  }, [toasts]);

  const unread = data?.unread ?? 0;
  return (
    <>
      <button
        type="button"
        popoverTarget="bell"
        aria-label={unread ? t("Notifications, {n} new", { n: unread }) : t("Notifications")}
        className="press fixed right-3 top-2 z-20 grid h-10 w-10 place-items-center rounded-full border border-black/5 bg-white text-neutral-800 shadow-card md:right-6 md:top-6"
      >
        <svg viewBox="0 0 24 24" aria-hidden className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 16V11a6 6 0 0112 0v5l1.500 2h-15zM10 20.500h4" />
        </svg>
        {unread > 0 && (
          <span aria-hidden className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-red-700 px-1 text-[11px] font-semibold text-white">
            {unread}
          </span>
        )}
      </button>
      <div
        ref={panel}
        id="bell"
        popover="auto"
        {...around}
        aria-label={t("Notifications")}
        onToggle={(e) => {
          if (e.newState === "closed" && unread) {
            setData((d) => d && { ...d, unread: 0, items: d.items.map((i) => ({ ...i, read: true })) });
            void readNotifications();
          }
        }}
        className="sheet fixed bottom-auto left-auto right-3 top-14 m-0 max-h-[70vh] w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-black/10 bg-white p-2 text-neutral-900 shadow-2xl md:right-6 md:top-[4.5rem]"
      >
        <h2 className="px-3 py-2 font-semibold">{t("Notifications")}</h2>
        {!data?.items.length && <p className="px-3 pb-4 text-sm text-neutral-600">{t("You'll hear here when something needs you.")}</p>}
        <ul>
          {data?.items.map((i) => (
            <li key={i.id}>
              <Link href={i.href} onClick={() => panel.current?.hidePopover()} className="flex gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-neutral-50">
                <span aria-hidden className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", i.read ? "bg-transparent" : "bg-red-700")} />
                <span className="min-w-0">
                  <span dir="auto" className="block font-medium rtl:text-right">{i.title}</span>
                  {i.detail && <span dir="auto" className="block truncate rtl:line-clamp-2 rtl:whitespace-normal rtl:text-right text-neutral-600">{i.detail}</span>}
                  <span suppressHydrationWarning className="block text-xs text-neutral-500">{arabic ? agoAr(new Date(i.at)) : timeAgo(new Date(i.at))}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <div aria-live="polite" {...around} className="pointer-events-none fixed inset-x-3 top-14 z-30 flex flex-col items-end gap-2 md:right-6 md:top-[4.5rem]">
        {!quiet && toasts.map((n) => (
          <Link
            key={n.id}
            href={n.href}
            onClick={() => setToasts((x) => x.filter((i) => i.id !== n.id))}
            className="rise pointer-events-auto w-full max-w-sm rounded-2xl bg-neutral-900 px-5 py-4 text-sm text-white shadow-2xl"
          >
            <span className="block font-semibold"><bdi>{n.title}</bdi></span>
            {n.detail && <span className="block truncate text-neutral-300"><bdi>{n.detail}</bdi></span>}
          </Link>
        ))}
      </div>
    </>
  );
}
