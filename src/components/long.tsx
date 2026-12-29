import Link from "next/link";
import type { ReactNode } from "react";
import type { Say } from "@/lib/say";
import { Input, Button } from "./ui";

type Params = Record<string, string | string[] | undefined>;
type Cut<T> = { rows: T[]; /** A box to find something, once the list is too long to read. */ find: ReactNode; /** How much is shown, and a way to see more. */ more: ReactNode; none: boolean; /** Someone is looking through it, so what folds away has to stay open. */ on: boolean };

/**
 * Long lists, one part at a time. A small studio never notices it; a company with a thousand orders gets a page that opens at once.
 * Nothing is left out without saying so. `?at=ID` puts one row first, for links that point at it.
 */
export function longer(params: Params, t: Say) {
  const one = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : "");
  const others = (...skip: string[]) => Object.entries(params).flatMap(([k, v]) => (typeof v === "string" && v && !skip.includes(k) ? [[k, v] as [string, string]] : []));
  return function cut<T>(key: string, all: T[], { step = 30, text, id, box = "border-t border-neutral-100 px-5 py-4" }: { step?: number; text?: (row: T) => string; id?: (row: T) => string; box?: string } = {}): Cut<T> {
    const q = text ? one(`${key}-find`).trim().slice(0, 100) : "", words = q.toLowerCase().split(/\s+/).filter(Boolean), at = one("at");
    let rows = words.length ? all.filter((r) => { const s = text!(r).toLowerCase(); return words.every((w) => s.includes(w)); }) : all;
    const first = at && id ? rows.find((r) => id(r) === at) : undefined;
    if (first && rows.indexOf(first) >= step) rows = [first, ...rows.filter((r) => r !== first)];
    const n = Math.min(100_000, Math.max(step, Math.floor(Number(one(key))) || step)), left = rows.length - n;
    const href = `?${new URLSearchParams([...others(key), [key, String(n * 2)]])}`;
    return {
      rows: rows.slice(0, n), none: !!q && !rows.length, on: !!(q || one(key) || first),
      find: text && (all.length > step || q) ? (
        <form id={`${key}-list`} action={`#${key}-list`} className={`flex scroll-mt-24 flex-wrap items-center gap-2 ${box}`}>
          {others(key, `${key}-find`, "at").map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <Input name={`${key}-find`} type="search" defaultValue={q} placeholder={t("Find in this list")} aria-label={t("Find in this list")} className="max-w-xs flex-1" />
          <Button variant="secondary">{t("Find")}</Button>
          {q && <span role="status" className="text-sm text-neutral-600">{rows.length ? t("{n} of {all}", { n: rows.length, all: all.length }) : t("Nothing here matches.")}</span>}
        </form>
      ) : null,
      more: left > 0 ? (
        <p className={`flex flex-wrap items-center justify-between gap-3 text-sm text-neutral-600 ${box}`}>
          <span className="tabular-nums">{t("{n} of {all}", { n, all: rows.length })}</span>
          <Link href={href} scroll={false} className="press rounded-full border border-neutral-300 bg-white px-5 py-2 font-medium text-neutral-900">{t("Show {n} more", { n: Math.min(n, left) })}</Link>
        </p>
      ) : null,
    };
  };
}
