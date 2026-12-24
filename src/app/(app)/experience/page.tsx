import type { Metadata } from "next";
import Link from "next/link";
import { addStarter } from "@/app/actions/studio";
import { createRoom } from "@/app/actions/rooms";
import { requirePermission } from "@/lib/auth";
import { timeAgo } from "@/lib/leads";
import { SCENES, type SceneKey } from "@/lib/library";
import { moneyShort } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { browseProducts, buildScene, categories, listMaterials, listRooms } from "@/lib/room-service";
import { designLeads, sceneProducts } from "@/lib/studio-data";
import { ActionForm } from "@/components/action-form";
import { ScenePicture } from "@/components/room/scene-picture";
import { Button, Card, Field, Input, PageHeader, Select, cx } from "@/components/ui";
import { Tag } from "../leads/badges";
import { linkClass } from "../procurement/parts";
import { Picture } from "../catalogue/picture";

export const metadata: Metadata = { title: "Experience centre" };

export default async function ExperiencePage({ searchParams }: PageProps<"/experience">) {
  const ctx = await requirePermission("view_catalogue");
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? sp[k] : "");
  const [q, category, leadId] = [one("q"), one("category"), one("lead")];
  const page = Math.max(1, Number(one("page")) || 1);
  const looking = !!(q || category);
  const [cats, rooms, leads, found, mats, items] = await Promise.all([
    categories(ctx.studio.id), looking ? [] : listRooms(actorOf(ctx)), looking ? [] : designLeads(ctx), looking ? browseProducts(ctx.studio.id, { q, category, page }) : { rows: [], more: false },
    looking ? [] : listMaterials(ctx.studio.id), looking ? [] : sceneProducts(ctx.studio.id),
  ]);
  const total = cats.reduce((s, c) => s + c.count, 0);
  const link = (n: number) => `/experience?${new URLSearchParams({ ...(q && { q }), ...(category && { category }), page: String(n) })}`;

  return (
    <>
      <PageHeader title="Experience centre" description="Open a room with your client, change anything, and see the price as you go." />
      <form className="mb-8 flex flex-wrap gap-2" role="search">
        <Input name="q" type="search" defaultValue={q} placeholder={`Search ${total.toLocaleString("en-US")} products`} aria-label="Search products" className="min-w-52 flex-1" />
        <Select name="category" defaultValue={category} aria-label="Category" className="w-auto max-w-full"><option value="">All categories</option>{cats.map((c) => <option key={c.name} value={c.name}>{c.name} ({c.count})</option>)}</Select>
        <Button>Show</Button>
      </form>

      {total === 0 && (
        <Card className="mb-8 text-center">
          <h2 className="text-xl font-semibold tracking-tight">Nothing to show customers yet</h2>
          <p className="mx-auto mt-2 max-w-md text-neutral-600">Add the ready-made library of furniture and finishes, or import a price list and mark products as shown to customers.</p>
          {can(ctx.role, "manage_catalogue") && <div className="mt-5 inline-block"><ActionForm action={addStarter} buttons={[{ label: "Add the library" }]} /></div>}
        </Card>
      )}

      {looking ? (
        <section aria-label="Products">
          <div className="mb-5 flex items-baseline justify-between gap-4"><h2 className="text-2xl font-semibold tracking-tight">{category || `Results for "${q}"`}</h2><Link href="/experience" className={linkClass}>All categories</Link></div>
          {found.rows.length === 0 ? <p className="text-neutral-600">Nothing matches. Try fewer words.</p> : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 xl:grid-cols-4">
              {found.rows.map((p) => (
                <li key={p.id}>
                  <Link href={`/experience/products/${p.id}`} className="lift block h-full overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
                    <Picture p={{ name: p.name, imageUrl: p.image, shape: p.shape, widthMm: p.w, depthMm: p.d, heightMm: p.h }} className="h-36 sm:h-48" />
                    <span className="block p-4">
                      <span className="block font-medium leading-snug">{p.name}</span>
                      <span className="mt-1 line-clamp-2 text-sm text-neutral-600">{p.description}</span>
                      <span className="mt-3 flex flex-wrap items-center justify-between gap-1 text-sm"><span className="font-semibold tabular-nums">{moneyShort(p.priceFils)}</span>{p.inStock && <Tag>In stock</Tag>}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <nav aria-label="Pages" className="mt-6 flex justify-between text-sm">{page > 1 ? <Link className={linkClass} href={link(page - 1)}>Previous</Link> : <span />}{found.more && <Link className={linkClass} href={link(page + 1)}>Next</Link>}</nav>
        </section>
      ) : (
        <>
          <section aria-labelledby="start" className="mb-12">
            <h2 id="start" className="mb-4 text-2xl font-semibold tracking-tight">Start a room</h2>
            <ActionForm action={createRoom} buttons={[{ label: "Open the room" }]}>
              <fieldset>
                <legend className="sr-only">Starting point</legend>
                <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                  {(Object.keys(SCENES) as SceneKey[]).map((k, n) => (
                    <label key={k} className="lift cursor-pointer overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card has-checked:ring-2 has-checked:ring-neutral-900 has-focus-visible:outline-2">
                      <input type="radio" name="scene" value={k} defaultChecked={n === 0} className="sr-only" />
                      <ScenePicture data={buildScene(k, mats, items)} mats={mats} className="h-28 bg-neutral-100 sm:h-36" />
                      <span className="block p-4"><span className="block font-semibold">{SCENES[k].label}</span><span className="block text-sm text-neutral-600">{SCENES[k].hint}</span></span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Client"><Select name="leadId" defaultValue={leadId}><option value="">No client yet, just showing</option>{leads.map((l) => <option key={l.id} value={l.id}>{l.client}: {l.title}</option>)}</Select></Field>
                <Field label="Room name"><Input name="name" maxLength={120} placeholder="Ground floor reception" /></Field>
              </div>
            </ActionForm>
          </section>

          {rooms.length > 0 && (
            <section aria-labelledby="rooms" className="mb-12">
              <h2 id="rooms" className="mb-4 text-2xl font-semibold tracking-tight">Your rooms</h2>
              <ul className="divide-y divide-neutral-200 overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
                {rooms.map((r) => (
                  <li key={r.id}>
                    <Link href={`/experience/rooms/${r.id}`} className="press flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-4 hover:bg-neutral-50">
                      <span className="min-w-0"><span className="block font-medium">{r.name}</span><span className="block text-sm text-neutral-600">{r.lead ?? "No client yet"}, {r.items} items</span></span>
                      <span className="flex items-center gap-3 text-sm text-neutral-600">{r.chosenAt ? <Tag tone="solid">Chosen by {r.chosenBy}</Tag> : r.viewedAt ? <Tag tone="outline">Client opened it</Tag> : r.sharedAt ? <Tag>Shared</Tag> : null}{timeAgo(r.updatedAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="library">
            <h2 id="library" className="mb-4 text-2xl font-semibold tracking-tight">Browse by category</h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {cats.map((c, n) => (
                <li key={c.name} className={cx(n < 2 && total > 100 && "col-span-2")}>
                  <Link href={`/experience?${new URLSearchParams({ category: c.name })}`} className="lift block h-full overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
                    <Picture p={{ name: c.name, imageUrl: c.image, shape: c.shape, widthMm: c.w, depthMm: c.d, heightMm: c.h }} className="h-32 sm:h-40" />
                    <span className="block p-4"><span className="block font-semibold">{c.name}</span><span className="block text-sm text-neutral-600">{c.count} products, from {moneyShort(c.fromFils)}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  );
}
