"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { addQuickTask } from "@/app/actions/day";
import { useTongue } from "@/components/say";
import { cx } from "@/components/ui";
import { readLead } from "@/lib/read-text";
import { Icon } from "./icons";

export type SearchHit = { kind: string; title: string; detail: string; href: string };
type Row = SearchHit & { task?: true };

const OPEN = "fitwise:search";
export const openSearch = () => window.dispatchEvent(new Event(OPEN));

/** Search from anywhere with ⌘K or Ctrl K. */
export function Search({ pages, adds = false }: { pages: { href: string; label: string }[]; /** May add leads. */ adds?: boolean }) {
  const router = useRouter(), { t, around } = useTongue();
  const dialog = useRef<HTMLDialogElement>(null);
  const latest = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [at, setAt] = useState(0);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const [said, setSaid] = useState("");

  useEffect(() => {
    const show = () => {
      if (!dialog.current?.open) dialog.current?.showModal();
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (dialog.current?.open) dialog.current.close();
        else show();
      }
    };
    window.addEventListener(OPEN, show);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN, show);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  function type(value: string) {
    setQuery(value);
    setSaid("");
    setAt(0);
    clearTimeout(timer.current);
    const run = ++latest.current; // Answers to older keystrokes are ignored.
    if (value.trim().length < 2) {
      setHits([]);
      setState("idle");
      return;
    }
    setState("busy");
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?${new URLSearchParams({ q: value })}`, { signal: AbortSignal.timeout(15_000) });
        if (!res.ok) throw new Error(String(res.status));
        const found: SearchHit[] = await res.json();
        if (run !== latest.current) return;
        setHits(found);
        setState("idle");
      } catch {
        if (run === latest.current) setState("failed");
      }
    }, 160);
  }

  const words = query.trim().toLowerCase();
  const plain = query.trim();
  const message = adds && plain.length > 20 && !!readLead(plain).phone;
  const rows: Row[] = [
    ...(message ? [{ kind: "New lead", title: t("Make a lead from this message"), detail: t("Filled in for you"), href: `/leads/new?${new URLSearchParams({ text: plain.slice(0, 1500) })}` }] : []),
    ...hits,
    ...pages.filter((p) => `${p.label} ${t(p.label)}`.toLowerCase().includes(words)).map((p) => ({ kind: "Go to", title: t(p.label), detail: "", href: p.href })),
    // More than one word can be something to remember.
    ...(!message && plain.length > 5 && plain.includes(" ") ? [{ kind: "New task", title: plain, detail: t("Put it on my list"), href: "#task", task: true as const }] : []),
  ];
  async function note() {
    const r = await addQuickTask(plain).catch(() => ({ error: "No connection. Try again.", ok: undefined }));
    if (r.ok) { type(""); router.refresh(); }
    setSaid(r.ok ?? r.error ?? "");
  }
  const go = (r: Row) => {
    if (r.task) return void note();
    dialog.current?.close();
    router.push(r.href);
  };
  function onKeyDown(e: KeyboardEvent) {
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (step && rows.length) {
      e.preventDefault();
      const next = (at + step + rows.length) % rows.length;
      setAt(next);
      document.getElementById(`hit-${next}`)?.scrollIntoView({ block: "nearest" });
    }
    if (e.key === "Enter" && rows[at]) {
      e.preventDefault();
      go(rows[at]);
    }
  }

  return (
    <dialog
      ref={dialog}
      {...around}
      aria-label={t("Search")}
      onClose={() => type("")}
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
      className="sheet mx-auto mt-[12vh] w-[min(40rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-black/10 bg-white/90 p-0 text-neutral-900 shadow-2xl backdrop-blur-2xl"
    >
      <div className="flex items-center gap-3 px-5">
        <Icon name="search" className="h-5 w-5 text-neutral-500" />
        <input
          autoFocus
          value={query}
          onChange={(e) => type(e.target.value)}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded="true"
          aria-controls="hits"
          aria-activedescendant={rows[at] ? `hit-${at}` : undefined}
          aria-label={t("Search, or write a task")}
          placeholder={t("Search, or “Call Noor on Thursday”")}
          autoComplete="off"
          className="h-16 min-w-0 flex-1 bg-transparent text-xl outline-none placeholder:text-neutral-500"
        />
        <button type="button" onClick={() => dialog.current?.close()} className="rounded-md bg-neutral-200 px-2 py-1 text-xs font-medium text-neutral-700">{t("Close")}</button>
      </div>
      <ul id="hits" role="listbox" aria-label={t("Results")} className="max-h-[50vh] overflow-y-auto border-t border-black/5 p-2 empty:hidden">
        {rows.map((r, n) => (
          <li
            key={r.href}
            id={`hit-${n}`}
            role="option"
            aria-selected={n === at}
            onMouseMove={() => at !== n && setAt(n)}
            onClick={() => go(r)}
            className={cx("flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm", n === at && "bg-neutral-900 text-white")}
          >
            <span className={cx("w-16 shrink-0 text-xs", n === at ? "text-neutral-300" : "text-neutral-500")}>{t(r.kind)}</span>
            <span className="min-w-0 flex-1 truncate font-medium" dir="auto">{r.title}</span>
            <span className={cx("shrink-0 text-xs", n === at ? "text-neutral-300" : "text-neutral-500")}><bdi>{t(r.detail)}</bdi></span>
          </li>
        ))}
      </ul>
      <p role="status" className="px-5 pb-4 pt-3 text-sm text-neutral-500 empty:hidden">
        {t(said) || (state === "failed" ? t("Search isn't working right now. Try again.") : rows.length === 0 && state === "idle" ? t("Nothing found for “{a}”", { a: query.trim() }) : null)}
      </p>
    </dialog>
  );
}
