import type { Metadata } from "next";
import Link from "next/link";
import { addStarter } from "@/app/actions/studio";
import { createRoom } from "@/app/actions/rooms";
import { requirePermission } from "@/lib/auth";
import { SCENES, type SceneKey } from "@/lib/library";
import { moneyShort } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { byDepartment } from "@/lib/departments";
import { SPACE_OF } from "@/lib/planner";
import { can } from "@/lib/roles";
import { SEGMENTS, SEGMENT_KEYS, segmentInfo } from "@/lib/segments";
import { StandardPicks } from "@/components/standard-picks";
import { browseProducts, buildScene, categories, kindsIn, listMaterials, listRooms, materialUse, standards, suggestRooms } from "@/lib/room-service";
import { designLeads, sceneProducts } from "@/lib/studio-data";
import { ActionForm } from "@/components/action-form";
import { KIND_LABEL, availabilityIn } from "@/lib/materials";
import { DesignIdeas } from "@/components/room/design-ideas";
import { swatch } from "@/components/room/swatch";
import { ScenePicture } from "@/components/room/scene-picture";
import { Button, Card, Field, Input, PageHeader, Select, cx } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Tag } from "../leads/badges";
import { linkClass } from "../procurement/parts";
import { Picture } from "../catalogue/picture";

export const metadata: Metadata = { title: "Experience centre" };

export default async function ExperiencePage({ searchParams }: PageProps<"/experience">) {
  const ctx = await requirePermission("view_catalogue");
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? sp[k] : "");
  const [q, category, leadId] = [one("q"), one("category"), one("lead")];
  const kind = category ? one("kind") : "";
  const page = Math.max(1, Number(one("page")) || 1);
  const min = Math.max(0, Number(one("min")) || 0);
  const max = Math.max(0, Number(one("max")) || 0);
  const stocked = one("stock") === "1";
  const byPrice = one("sort") === "price";
  const looking = !!(q || category || min || max || stocked);
  const who = SEGMENT_KEYS.find((k) => k === one("for"));
  const [cats, rooms, leads, found, mats, items, picks, layouts, popular, kinds] = await Promise.all([
    categories(ctx.studio.id), looking ? [] : listRooms(actorOf(ctx)), looking ? [] : designLeads(ctx), looking ? browseProducts(ctx.studio.id, { q, category, kind, page, minFils: min * 100, maxFils: max * 100, stocked, byPrice }) : { rows: [], more: false },
    looking ? [] : listMaterials(ctx.studio.id), looking ? [] : sceneProducts(ctx.studio.id),
    looking ? (page === 1 && category && !q && !kind ? standards(ctx.studio.id, [category]) : []) : who ? standards(ctx.studio.id, segmentInfo(who).categories) : [],
    looking || !who ? [] : suggestRooms(ctx.studio.id, who, segmentInfo(who).level), looking || !who ? null : materialUse(ctx.studio.id), category ? kindsIn(ctx.studio.id, category) : [],
  ]);
  // Only what suits the chosen customer. A restaurant owner has no use for an office.
  const scenes: SceneKey[] = who ? [...segmentInfo(who).rooms, "empty"] : (Object.keys(SCENES) as SceneKey[]);
  // Finishes from these layouts that can be had now, the ones this studio uses most first.
  const suited = [...new Map(layouts.flatMap((l) => l.mats).map((m) => [m.id, m])).values()].filter((m) => m.status !== "unavailable").sort((a, b) => (popular?.get(b.id) ?? 0) - (popular?.get(a.id) ?? 0) || (b.left ?? 0) - (a.left ?? 0)).slice(0, 18);
  const departments = byDepartment(cats);
  const total = cats.reduce((s, c) => s + c.count, 0);
  const link = (n: number) => `/experience?${new URLSearchParams({ ...(q && { q }), ...(category && { category }), ...(kind && { kind }), ...(min && { min: String(min) }), ...(max && { max: String(max) }), ...(stocked && { stock: "1" }), ...(byPrice && { sort: "price" }), page: String(n) })}`;

  const speaks = await tongue(), { t, around, unit, list, ago, lang } = speaks;
  return (
    <div {...around}>
      <PageHeader title={t("Experience centre")} description={t("Open a room with your client, change anything, and see the price as you go.")} />
      <form className="mb-8 flex flex-wrap gap-2" role="search">
        <Input name="q" type="search" defaultValue={q} placeholder={t("Search {n} products", { n: total.toLocaleString("en-US") })} aria-label={t("Search products")} className="min-w-52 flex-1" />
        <Select name="category" defaultValue={category} aria-label={t("Category")} className="w-auto max-w-full"><option value="">{t("All categories")}</option>{departments.map(([d, group]) => <optgroup key={d} label={t(d)}>{group.map((c) => <option key={c.name} value={c.name}>{t(c.name)} ({c.count})</option>)}</optgroup>)}</Select>
        <Input name="min" inputMode="numeric" defaultValue={min || ""} placeholder={t("From AED")} aria-label={t("Lowest price in AED")} className="w-28" />
        <Input name="max" inputMode="numeric" defaultValue={max || ""} placeholder={t("Up to AED")} aria-label={t("Highest price in AED")} className="w-28" />
        <Select name="sort" defaultValue={byPrice ? "price" : ""} aria-label={t("Order")} className="w-auto"><option value="">{t("By name")}</option><option value="price">{t("Lowest price first")}</option></Select>
        <label className="flex items-center gap-2 px-1 text-sm"><input type="checkbox" name="stock" value="1" defaultChecked={stocked} />{t("In stock")}</label>
        <Button>{t("Show")}</Button>
      </form>

      {total === 0 && (
        <Card className="mb-8 text-center">
          <h2 className="text-xl font-semibold tracking-tight">{t("Nothing to show customers yet")}</h2>
          <p className="mx-auto mt-2 max-w-md text-neutral-600">{t("Add the ready-made library of furniture and finishes, or import a price list and mark products as shown to customers.")}</p>
          {can(ctx.role, "manage_catalogue") && <div className="mt-5 inline-block"><ActionForm action={addStarter} buttons={[{ label: "Add the library" }]} /></div>}
        </Card>
      )}

      {looking ? (
        <section aria-label={t("Products")}>
          <div className="mb-5 flex items-baseline justify-between gap-4"><h2 className="text-2xl font-semibold tracking-tight">{category ? t(category) : q ? t("Results for “{q}”", { q }) : t("Matching products")}</h2><Link href="/experience" className={linkClass}>{t("All categories")}</Link></div>
          {kinds.length > 0 && (
            <nav aria-label={t("Kinds")} className="mb-6 flex flex-wrap gap-2">
              {[{ name: "", many: 0 }, ...kinds].map((k) => <Link key={k.name} scroll={false} aria-current={k.name === kind || undefined} href={`/experience?${new URLSearchParams({ category, ...(k.name && { kind: k.name }) })}`} className={cx("press rounded-full border px-3.5 py-1.5 text-sm font-medium", k.name === kind ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white hover:bg-neutral-100")}>{k.name ? <bdi>{k.name}</bdi> : t("All")}{k.many > 1 && <span className={k.name === kind ? "text-neutral-300" : "text-neutral-600"}> {k.many}</span>}</Link>)}
            </nav>
          )}
          {picks.length > 0 && <div className="mb-10"><p className="mb-4 text-neutral-600">{t("Start here: one standard choice at each price level.")}</p><StandardPicks rows={picks} bare tongue={speaks} /></div>}
          {found.rows.length === 0 ? <p className="text-neutral-600">{t("Nothing matches. Try fewer words.")}</p> : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 xl:grid-cols-4">
              {found.rows.map((p) => (
                <li key={p.id}>
                  <Link href={`/experience/products/${p.id}`} className="lift block h-full overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
                    <Picture p={{ name: p.name, imageUrl: p.image, shape: p.shape, widthMm: p.w, depthMm: p.d, heightMm: p.h }} className="h-36 sm:h-48" />
                    <span className="block p-4">
                      <span className="block font-medium leading-snug"><bdi>{p.name}</bdi></span>
                      <span className="mt-1 line-clamp-2 text-sm text-neutral-600" dir="auto">{p.description}</span>
                      <span className="mt-3 flex flex-wrap items-center justify-between gap-1 text-sm"><span className="font-semibold tabular-nums">{moneyShort(p.priceFils)}{p.unit !== "pcs" && <span className="font-normal text-neutral-600"> {t("per {unit}", { unit: unit(p.unit) })}</span>}</span>{p.inStock ? <Tag>{t("In stock")}</Tag> : p.days ? <Tag tone="outline">{t("{n} days to order", { n: p.days })}</Tag> : null}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <nav aria-label={t("Pages")} className="mt-6 flex justify-between text-sm">{page > 1 ? <Link className={linkClass} href={link(page - 1)}>{t("Previous")}</Link> : <span />}{found.more && <Link className={linkClass} href={link(page + 1)}>{t("Next")}</Link>}</nav>
        </section>
      ) : (
        <>
          <section aria-labelledby="who" className="mb-12">
            <h2 id="who" className="mb-4 text-2xl font-semibold tracking-tight">{t("Who is it for?")}</h2>
            <ul className="flex flex-wrap gap-2">
              {SEGMENT_KEYS.map((k) => <li key={k}><Link href={k === who ? "/experience" : `/experience?for=${k}`} scroll={false} aria-current={k === who || undefined} className={cx("press block rounded-full border px-4 py-2 text-sm font-medium", k === who ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white hover:bg-neutral-100")}>{t(SEGMENTS[k].label)}</Link></li>)}
            </ul>
            {who && (
              <div className="mt-6">
                <Card className="mb-8 grid gap-4 p-5 text-sm sm:grid-cols-3">
                  <p><span className="block text-neutral-600">{t("They care about")}</span><span className="font-medium">{t(segmentInfo(who).cares)}</span></p>
                  <p><span className="block text-neutral-600">{t("Ask them")}</span><span className="font-medium">{t(segmentInfo(who).ask)}</span></p>
                  <p><span className="block text-neutral-600">{t("Services to offer")}</span>{segmentInfo(who).services.map((s, n) => <span key={s}>{n > 0 && (lang === "ar" ? "، " : ", ")}<Link className={linkClass} href={`/experience/services?${new URLSearchParams({ q: s })}`}><bdi>{s}</bdi></Link></span>)}</p>
                </Card>
                <DesignIdeas rooms={layouts} segment={who} leadId={leads.some((l) => l.id === leadId) ? leadId : ""} title={t("Furnished layouts: {a}", { a: lang === "ar" ? t(SEGMENTS[who].label) : SEGMENTS[who].label.toLowerCase() })} tongue={speaks} />
                {suited.length > 0 && (
                  <section aria-labelledby="suited" className="my-10">
                    <h2 id="suited" className="text-2xl font-semibold tracking-tight">{t("Materials that suit them")}</h2>
                    <p className="mb-4 mt-1 text-neutral-600">{t("From the layouts above, the ones you use most first. All can be had now.")}</p>
                    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                      {suited.map((m) => <li key={m.id} className="overflow-hidden rounded-2xl border border-black/5 bg-white shadow-card"><span aria-hidden className="block h-20" style={swatch(m)} /><span className="block p-3 text-sm"><span className="line-clamp-2 font-medium leading-snug"><bdi>{m.name}</bdi></span><span className="mt-1 block text-neutral-600">{list([t(KIND_LABEL[m.kind]), availabilityIn(t, m)])}</span>{(popular?.get(m.id) ?? 0) > 0 && <span className="block text-neutral-600">{t(popular!.get(m.id) === 1 ? "Used in one room" : "Used in {n} rooms", { n: popular!.get(m.id)! })}</span>}</span></li>)}
                    </ul>
                  </section>
                )}
                <StandardPicks rows={picks} level={segmentInfo(who).level} tongue={speaks} />
              </div>
            )}
            <Link href={`/experience/plan${who || leadId ? `?${new URLSearchParams({ ...(who && { for: who }), ...(leadId && { lead: leadId }) })}` : ""}`} className="lift mt-8 flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-neutral-900 p-6 text-white sm:p-8">
              <span><span className="block text-2xl font-semibold tracking-tight">{t("Plan a whole space")}</span><span className="mt-1 block max-w-xl text-neutral-300">{t("Give the size, the shape, the rooms and the partitions. The layout draws and furnishes itself.")}</span></span>
              <span className="rounded-full bg-white px-5 py-2.5 text-sm font-medium text-neutral-900">{t("Start planning")}</span>
            </Link>
          </section>

          <Link href={`/experience/sets${who || leadId ? `?${new URLSearchParams({ ...(who && { for: SPACE_OF[who] }), ...(leadId && { lead: leadId }) })}` : ""}`} className="lift mb-12 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-black/5 bg-white p-6 shadow-card sm:p-8">
            <span><span className="block text-2xl font-semibold tracking-tight">{t("Ready sets")}</span><span className="mt-1 block max-w-xl text-neutral-600">{t("One part of a space at a time: a manager's cabin, a meeting room for ten, a reception, a TV wall, a partition, booths. Choose the type and the numbers.")}</span></span>
            <span className="rounded-full bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white">{t("See the sets")}</span>
          </Link>

          <section aria-labelledby="start" className="mb-12">
            <h2 id="start" className="mb-1 text-2xl font-semibold tracking-tight">{t("Start with one room")}</h2>
            <p className="mb-4 text-neutral-600">{who ? t("Rooms for this kind of client: {a}.", { a: lang === "ar" ? t(SEGMENTS[who].label) : SEGMENTS[who].label.toLowerCase() }) : t("Choose who it is for above to see only what suits them.")}</p>
            <ActionForm action={createRoom} buttons={[{ label: "Open the room" }]}>
              <fieldset>
                <legend className="sr-only">{t("Starting point")}</legend>
                <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                  {scenes.map((k, n) => (
                    <label key={k} className="lift cursor-pointer overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card has-checked:ring-2 has-checked:ring-neutral-900 has-focus-visible:outline-2">
                      <input type="radio" name="scene" value={k} defaultChecked={n === 0} className="sr-only" />
                      <ScenePicture data={buildScene(k, mats, items)} mats={mats} className="h-28 bg-neutral-100 sm:h-36" />
                      <span className="block p-4"><span className="block font-semibold">{t(SCENES[k].label)}</span><span className="block text-sm text-neutral-600">{t(SCENES[k].hint)}</span></span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("Client")}><Select name="leadId" defaultValue={leadId}><option value="">{t("No client yet, just showing")}</option>{leads.map((l) => <option key={l.id} value={l.id}>{l.client}: {l.title}</option>)}</Select></Field>
                <Field label={t("Room name")}><Input name="name" maxLength={120} placeholder={t("Ground floor reception")} /></Field>
              </div>
            </ActionForm>
          </section>

          {rooms.length > 0 && (
            <section aria-labelledby="rooms" className="mb-12">
              <h2 id="rooms" className="mb-4 text-2xl font-semibold tracking-tight">{t("Your rooms")}</h2>
              <ul className="divide-y divide-neutral-200 overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
                {rooms.map((r) => (
                  <li key={r.id}>
                    <Link href={`/experience/rooms/${r.id}`} className="press flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-4 hover:bg-neutral-50">
                      <span className="min-w-0"><span className="block font-medium"><bdi>{r.name}</bdi></span><span className="block text-sm text-neutral-600">{list([r.lead ?? t("No client yet"), t("{n} items", { n: r.items })])}</span></span>
                      <span className="flex items-center gap-3 text-sm text-neutral-600">{r.chosenAt ? <Tag tone="solid">{t("Chosen by {a}", { a: r.chosenBy! })}</Tag> : r.viewedAt ? <Tag tone="outline">{t("Client opened it")}</Tag> : r.sharedAt ? <Tag>{t("Shared")}</Tag> : null}{ago(r.updatedAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="library">
            <h2 id="library" className="mb-1 text-2xl font-semibold tracking-tight">{t("The library")}</h2>
            <p className="mb-6 text-neutral-600">{t("{n} products in {m} categories.", { n: total.toLocaleString("en-US"), m: cats.length })} <Link href="/experience/services" className={linkClass}>{t("Services, A to Z")}</Link></p>
            <nav aria-label={t("Departments")} className="mb-8 flex flex-wrap gap-2">{departments.map(([name], n) => <a key={name} href={`#d${n}`} className="press rounded-full bg-neutral-200 px-3.5 py-1.5 text-sm font-medium hover:bg-neutral-300">{t(name)}</a>)}</nav>
            {departments.map(([name, group], n) => (
              <section key={name} id={`d${n}`} aria-label={t(name)} className="mb-10 scroll-mt-20">
                <h3 className="mb-3 text-lg font-semibold tracking-tight">{t(name)}</h3>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
                  {group.map((c) => (
                    <li key={c.name}>
                      <Link href={`/experience?${new URLSearchParams({ category: c.name })}`} className="lift block h-full overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
                        <Picture p={{ name: c.cover, imageUrl: c.image, shape: c.shape, widthMm: c.w, depthMm: c.d, heightMm: c.h }} className="h-32 sm:h-36" />
                        <span className="block p-4"><span className="block font-semibold">{t(c.name)}</span><span className="block text-sm text-neutral-600">{t("{n} products, from {money}", { n: c.count.toLocaleString("en-US"), money: moneyShort(c.fromFils) })}</span></span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
