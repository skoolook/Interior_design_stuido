import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { SPACE_KEYS, spaceInfo } from "@/lib/planner";
import { moneyShort } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { getRoom, setKit, usualSets } from "@/lib/room-service";
import { PARTS, setInfo } from "@/lib/sets";
import { SetPicture } from "@/components/room/scene-picture";
import { Card, PageHeader, cx } from "@/components/ui";
import { linkClass } from "../../procurement/parts";

export const metadata: Metadata = { title: "Ready sets" };

export default async function SetsPage({ searchParams }: PageProps<"/experience/sets">) {
  const ctx = await requirePermission("view_catalogue");
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? sp[k] : "");
  const [kit, row] = await Promise.all([setKit(ctx.studio.id), one("room") ? getRoom(actorOf(ctx), one("room")) : null]);
  const all = usualSets(kit);
  const space = SPACE_KEYS.find((k) => k === one("for"));
  const shown = all.filter((s) => !space || setInfo(s.key).fits.includes(space));
  const keep = { ...(row && { room: row.room.id }), ...(one("lead") && { lead: one("lead") }) };
  const to = (extra: Record<string, string>) => { const q = new URLSearchParams({ ...keep, ...extra }).toString(); return q ? `?${q}` : ""; };
  return (
    <>
      <Link href={row ? `/experience/rooms/${row.room.id}` : "/experience"} className="text-sm text-neutral-600 hover:text-neutral-900">← {row ? row.room.name : "Experience centre"}</Link>
      <div className="mt-3"><PageHeader title="Ready sets" description={row ? `Choose what to add to "${row.room.name}".` : "One part of a space at a time. Choose the type and the numbers, see it in 3D, and put it in a room or a quotation."} /></div>
      {all.length === 0 ? <Card>The sets are made of the ready-made library. Add it from the <Link href="/experience" className={linkClass}>experience centre</Link> first.</Card> : (
        <>
          <nav aria-label="Kind of space" className="mb-8 flex flex-wrap gap-2">
            {[null, ...SPACE_KEYS].map((k) => <Link key={k ?? "all"} href={`/experience/sets${to(k ? { for: k } : {})}`} scroll={false} aria-current={(k ?? undefined) === space || undefined} className={cx("press rounded-full border px-4 py-2 text-sm font-medium", (k ?? undefined) === space ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white hover:bg-neutral-100")}>{k ? spaceInfo(k).label : "All spaces"}</Link>)}
          </nav>
          {!row && <Link href={`/experience/sets/space${to(space ? { for: space } : {})}`} className="lift mb-10 flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-neutral-900 p-6 text-white shadow-card">
            <span><span className="block text-xl font-semibold tracking-tight">Join sets into a space</span><span className="mt-1 block text-neutral-300">Three cabins, a meeting room and a reception: get the floor area, a layout and one price.</span></span>
            <span className="rounded-full bg-white px-5 py-2.5 text-sm font-medium text-neutral-900">Start a list</span>
          </Link>}
          {PARTS.map((part) => {
            const list = shown.filter((s) => setInfo(s.key).part === part);
            return list.length > 0 && (
              <section key={part} aria-label={part} className="mb-10">
                <h2 className="mb-4 text-xl font-semibold tracking-tight">{part}</h2>
                <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
                  {list.map((s) => {
                    const info = setInfo(s.key);
                    const types = Object.keys(info.types).length;
                    return (
                      <li key={s.key}>
                        <Link href={`/experience/sets/${s.key}${to(space ? { for: space } : {})}`} className="lift flex h-full flex-col overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
                          <SetPicture data={s.data} mats={kit.mats} className="h-36 bg-neutral-100 p-2 sm:h-44" />
                          <span className="flex flex-1 flex-col p-4 text-sm">
                            <span className="text-base font-semibold leading-snug">{info.label}</span>
                            <span className="mt-0.5 text-neutral-600">{info.hint}</span>
                            <span className="mt-auto pt-3 text-neutral-600">{types} types, from <span className="font-semibold tabular-nums text-neutral-900">{moneyShort(s.fromFils)}</span></span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </>
      )}
    </>
  );
}
