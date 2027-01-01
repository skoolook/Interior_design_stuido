import "server-only";
import { SURE_DAYS, wordOn } from "./papers";
import { and, asc, count, desc, eq, gte, isNotNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { leads, materials, photos, products, quotationLines, quotations, rooms, stockMoves, type Trade } from "@/db/schema";
import { ownLeads } from "./lead-data";
import { DEFAULT_RATES, freeX, newItem, newUnit, priceRoom, sellingRates, usedMaterials, usedProducts, type Goods, type MakingRates, type RoomData } from "./cabinet";
import { sniffType } from "./files";
import { SALES_DESK } from "./leads";
import { onOpened } from "./automation-service";
import { PLANNER_CODES, SPACE_OF, briefFor, planFacts, planSpace, spaceInfo, type Brief } from "./planner";
import { COVERS, SCENE_DATA, categoryRank, type SceneKey } from "./library";
import type { Mat, MaterialInput, Mats } from "./materials";
import { fail, need, newToken, type Actor, type Tx } from "./procurement-service";
import { can } from "./roles";
import { LEVELS, LOOKS, applyLook, finisher, type Alts, type Level, type LookKey } from "./levels";
import { segmentInfo, type Segment } from "./segments";
import { PART_FROM, partLook, type Part, type PartKind, type Parts } from "./parts";
import { SET_CODES, SET_KEYS, addToRoom, choice, setInfo, setRoom, type Choice } from "./sets";
import { NOT_PLACED, SHAPES } from "./shapes";
import { SPACE_CODES, freeName, joinSets, type SpaceRow } from "./space";
import { roomFor } from "./storage";
import { goesWith } from "./suggest";
import { leadFor, log, notify, onHand, ownLead, quoteFromRoom, quotedRooms, type QuoteLineInput } from "./studio-service";

/** The materials library and the 3D rooms of the experience centre. */

const MAX_MATERIALS = 3_000;
/** What is on the shelf of the products that share a code with a finish, in square metres. */
async function finishStock(studioId: string, tx: Tx | typeof db) {
  const rows = await tx
    .select({ code: products.code, unit: products.unit, l: materials.sheetL, w: materials.sheetW, n: sql<string>`coalesce(sum(${stockMoves.quantity}), 0)` })
    .from(products)
    .innerJoin(materials, and(eq(materials.studioId, products.studioId), eq(materials.code, products.code)))
    .leftJoin(stockMoves, eq(stockMoves.productId, products.id))
    .where(and(eq(products.studioId, studioId), isNotNull(products.reorderAt), inArray(products.unit, ["sqm", "sheet"])))
    .groupBy(products.id, materials.id);
  return new Map(rows.flatMap((r) => {
    const each = r.unit === "sqm" ? 1 : r.l && r.w ? (r.l * r.w) / 1e6 : 0;
    return each ? [[r.code, Math.max(0, Math.round(Number(r.n) * each * 10) / 10)] as const] : [];
  }));
}
export const canDesign = (actor: Actor) => SALES_DESK.includes(actor.role) || can(actor.role, "price_quotes") || actor.role === "designer" || actor.role === "project_manager";

// Materials ------------------------------------------------------------------

export async function listMaterials(studioId: string, alsoIds: string[] = [], tx: Tx | typeof db = db): Promise<Mat[]> {
  const [left, rows] = await Promise.all([finishStock(studioId, tx), tx
    .select({
      id: materials.id, vendor: materials.vendor, code: materials.code, name: materials.name, kind: materials.kind, pattern: materials.pattern, colour: materials.colour, photo: materials.photo,
      sheetL: materials.sheetL, sheetW: materials.sheetW, costFils: materials.costFils, upliftPct: materials.upliftPct, status: materials.status, leadDays: materials.leadDays,
    })
    .from(materials)
    .where(and(eq(materials.studioId, studioId), or(materials.active, alsoIds.length ? inArray(materials.id, alsoIds) : undefined)))
    .orderBy(asc(materials.kind), asc(materials.vendor), asc(materials.code))
    .limit(MAX_MATERIALS)]);
  return rows.map((m) => ({ ...m, left: left.get(m.code) ?? null }));
}
/** Adds the ready-made finishes, leaving any the studio already has as they are. */
export async function importLibraryMaterials(actor: Actor, rows: MaterialInput[]) {
  need(actor, "manage_catalogue");
  const [{ n }] = await db.select({ n: count() }).from(materials).where(eq(materials.studioId, actor.studioId));
  const room = Math.max(0, MAX_MATERIALS - n);
  if (!room) return 0;
  return (await db.insert(materials).values(rows.slice(0, room).map((r) => ({ ...r, studioId: actor.studioId }))).onConflictDoNothing().returning({ id: materials.id })).length;
}

/** The library without what anything costs, for screens a customer may look at. */
export const sellingMaterials = async (studioId: string) => (await listMaterials(studioId)).map((m) => ({ ...m, costFils: 0 }));

export async function importMaterials(actor: Actor, rows: MaterialInput[]) {
  need(actor, "manage_catalogue");
  const unique = [...new Map(rows.map((r) => [`${r.vendor}\n${r.code}`, r])).values()];
  if (unique.length > MAX_MATERIALS) fail(`Send up to ${MAX_MATERIALS.toLocaleString("en-US")} materials at a time`);
  if (unique.length === 0) return 0;
  const from = (c: string) => sql.raw(`excluded.${c}`);
  await db
    .insert(materials)
    .values(unique.map((r) => ({ ...r, studioId: actor.studioId })))
    .onConflictDoUpdate({
      target: [materials.studioId, materials.vendor, materials.code],
      set: {
        name: from("name"), kind: from("kind"), pattern: from("pattern"), colour: from("colour"), sheetL: from("sheet_l"), sheetW: from("sheet_w"), costFils: from("cost_fils"), upliftPct: from("uplift_pct"),
        status: from("status"), leadDays: from("lead_days"), active: sql`true`, updatedAt: new Date(),
      },
    });
  return unique.length;
}

export async function saveMaterial(actor: Actor, id: string | null, input: Omit<MaterialInput, "photo"> & { active?: boolean }) {
  need(actor, "manage_catalogue");
  return db.transaction(async (tx) => {
    const same = and(eq(materials.studioId, actor.studioId), eq(materials.vendor, input.vendor), eq(materials.code, input.code), id ? ne(materials.id, id) : undefined);
    if ((await tx.select({ id: materials.id }).from(materials).where(same)).length) fail(`${input.vendor} ${input.code} is already in the library`);
    const values = { ...input, updatedAt: new Date() };
    const [before] = id ? await tx.select().from(materials).where(and(eq(materials.id, id), eq(materials.studioId, actor.studioId))).for("update") : [];
    if (id && !before) fail("Material not found");
    if (!id) {
      const [row] = await tx.insert(materials).values({ ...values, studioId: actor.studioId }).returning({ id: materials.id });
      return row.id;
    }
    await tx.update(materials).set(values).where(eq(materials.id, id));
    if (input.status === "unavailable" && before.status !== "unavailable") await warnRooms(tx, actor, id, `${input.vendor} ${input.code} ${input.name}`);
    return id;
  });
}

/** Tells whoever designed with a material that it can't be had any more. */
export async function warnRooms(tx: Tx, actor: { studioId: string; userId: string | null }, id: string, name: string) {
  const using = await tx.select().from(rooms).where(and(eq(rooms.studioId, actor.studioId), sql`${rooms.data}::text like ${`%${id}%`}`)).limit(200);
  for (const r of using) await notify(tx, actor.studioId, [r.createdById], actor.userId, { title: `${name} is not available`, detail: `Pick another for "${r.name}"`, href: `/experience/rooms/${r.id}` });
}
export async function materialUse(studioId: string) {
  const all = await db.select({ data: rooms.data }).from(rooms).where(eq(rooms.studioId, studioId)).orderBy(desc(rooms.updatedAt)).limit(500);
  const n = new Map<string, number>();
  for (const { data } of all) for (const id of usedMaterials(data)) n.set(id, (n.get(id) ?? 0) + 1);
  return n;
}

// Photos ---------------------------------------------------------------------

export async function addPhoto(actor: Actor, target: { productId: string } | { materialId: string }, data: Buffer) {
  need(actor, "manage_catalogue");
  if (data.length === 0) fail("Choose a photo");
  if (data.length > 2_000_000) fail("Photos can be up to 2 MB");
  const contentType = sniffType(data);
  if (!contentType?.startsWith("image/")) fail("Upload a JPG, PNG or WebP photo");
  await db.transaction(async (tx) => {
    await roomFor(tx, actor.studioId, data.length);
    if ("productId" in target) {
      const [p] = await tx.select({ url: products.imageUrl }).from(products).where(and(eq(products.id, target.productId), eq(products.studioId, actor.studioId))).for("update");
      if (!p) fail("Product not found");
      const [{ n }] = await tx.select({ n: count() }).from(photos).where(eq(photos.productId, target.productId));
      if (n >= 8) fail("A product can hold 8 photos. Remove one first.");
      const [row] = await tx.insert(photos).values({ ...target, studioId: actor.studioId, contentType, data }).returning({ id: photos.id });
      if (!p.url) await tx.update(products).set({ imageUrl: `/photo/${row.id}`, updatedAt: new Date() }).where(eq(products.id, target.productId));
    } else {
      const [m] = await tx.select({ id: materials.id }).from(materials).where(and(eq(materials.id, target.materialId), eq(materials.studioId, actor.studioId))).for("update");
      if (!m) fail("Material not found");
      await tx.delete(photos).where(eq(photos.materialId, target.materialId));
      const [row] = await tx.insert(photos).values({ ...target, studioId: actor.studioId, contentType, data }).returning({ id: photos.id });
      await tx.update(materials).set({ photo: `/photo/${row.id}`, updatedAt: new Date() }).where(eq(materials.id, target.materialId));
    }
  });
}
export async function removePhoto(actor: Actor, id: string) {
  need(actor, "manage_catalogue");
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(photos).where(and(eq(photos.id, id), eq(photos.studioId, actor.studioId))).returning({ productId: photos.productId, materialId: photos.materialId });
    if (!row) fail("Photo not found");
    if (row.materialId) await tx.update(materials).set({ photo: null, updatedAt: new Date() }).where(eq(materials.id, row.materialId));
    if (row.productId) {
      const [next] = await tx.select({ id: photos.id }).from(photos).where(eq(photos.productId, row.productId)).orderBy(asc(photos.createdAt)).limit(1);
      await tx.update(products).set({ imageUrl: next ? `/photo/${next.id}` : null, updatedAt: new Date() }).where(and(eq(products.id, row.productId), eq(products.imageUrl, `/photo/${id}`)));
    }
  });
}
export const productPhotos = (productId: string) => db.select({ id: photos.id }).from(photos).where(eq(photos.productId, productId)).orderBy(asc(photos.createdAt));
export async function photo(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  return (await db.select({ contentType: photos.contentType, data: photos.data }).from(photos).where(eq(photos.id, id)))[0] ?? null;
}

// Products for customers -------------------------------------------------------

export type Showcase = { id: string; name: string; category: string | null; description: string | null; image: string | null; shape: string; w: number; d: number; h: number; priceFils: number; unit: string; /** On our own shelf, or confirmed by its supplier in the past two weeks. */ inStock: boolean; /** Days to get it, when its supplier orders it in. */ days?: number | null; spec: string | null; brand: string | null };
export const SHOW_PAGE = 24;
export type Browse = { q?: string; category?: string; /** The first words of a name, such as "Corner desk". */ kind?: string; page?: number; id?: string; minFils?: number; maxFils?: number; stocked?: boolean; byPrice?: boolean; /** Leaves out what is sold by the metre, sheet or box. */ placeable?: boolean };
const canPlace = sql`coalesce(${products.shape}, 'block') not in (${sql.join([...NOT_PLACED].map((s) => sql`${s}`), sql`, `)})`;
const onShelf = sql`(${products.reorderAt} is not null and (select coalesce(sum(m.quantity), 0) from stock_moves m where m.product_id = products.id) > 0)`;
const confirmed = sql`(${products.supplierStatus} = 'available' and coalesce(${products.supplierQty}, 1) > 0 and ${products.confirmedAt} > now() - make_interval(days => ${SURE_DAYS}::int))`;
const inStock = sql`(${onShelf} or ${confirmed})`;
/** What its supplier no longer has isn't shown to a customer, unless it is on our own shelf. */
const canSell = sql`(${products.supplierStatus} is distinct from 'unavailable' or ${onShelf})`;
const kindOf = sql<string>`split_part(${products.name}, ',', 1)`;
/** The different things in a category, such as corner desks and sit-stand desks, the most common first. */
export async function kindsIn(studioId: string, category: string) {
  const rows = await db.select({ name: kindOf, many: count(), fromFils: sql<string>`min(${products.priceFils})` }).from(products).where(and(eq(products.studioId, studioId), products.active, products.showcase, eq(products.category, category))).groupBy(kindOf).orderBy(desc(count()), kindOf).limit(41);
  // A category where every product has a name of its own has no kinds.
  return rows.length > 1 && rows.length <= 40 && rows.some((r) => r.many > 1) ? rows.map((r) => ({ ...r, fromFils: Number(r.fromFils) })) : [];
}
/** Only what a customer may see: no codes, costs or suppliers. */
export async function browseProducts(studioId: string, f: Browse): Promise<{ rows: Showcase[]; more: boolean }> {
  const page = Math.max(1, Math.min(200, f.page ?? 1));
  const words = (f.q ?? "").toLowerCase().trim().split(/\s+/).filter(Boolean).slice(0, 6);
  const where = and(
    eq(products.studioId, studioId), products.active, products.showcase, f.id ? eq(products.id, f.id) : undefined, f.category ? eq(products.category, f.category) : undefined, f.category && f.kind ? sql`${kindOf} = ${f.kind}` : undefined,
    f.minFils ? gte(products.priceFils, f.minFils) : undefined, f.maxFils ? lte(products.priceFils, f.maxFils) : undefined, f.stocked ? inStock : undefined, f.id ? undefined : canSell,
    f.placeable ? canPlace : undefined,
    ...words.map((w) => sql`${products.search} like ${`%${w.replace(/[\\%_]/g, "\\$&")}%`}`),
  );
  // As in findProducts: a search sorts the first few thousand matches, not all of them.
  const some = db.select({ id: products.id }).from(products).where(where).limit(3_000);
  const rows = await db
    .select()
    .from(products)
    .where(words.length ? sql`${products.id} = any(array(${some}))` : where)
    .orderBy(...(f.byPrice ? [asc(products.priceFils)] : [asc(products.category), asc(products.name)]), asc(products.id))
    .limit(SHOW_PAGE + 1)
    .offset((page - 1) * SHOW_PAGE);
  const shown = rows.slice(0, SHOW_PAGE);
  const stock = await onHand(db, shown.filter((p) => p.reorderAt != null).map((p) => p.id));
  return {
    more: rows.length > SHOW_PAGE,
    rows: shown.map((p) => showcase(p, stock.get(p.id) ?? null)),
  };
}
const showcase = (p: typeof products.$inferSelect, left: number | null): Showcase => ({
  id: p.id, name: p.name, category: p.category, description: p.description, image: p.imageUrl, spec: p.spec, brand: p.brand, unit: p.unit, priceFils: p.priceFils,
  ...((w) => ({ inStock: w === "shelf" || w === "sure", days: w === "order" ? p.supplierDays : null }))(wordOn({ onShelf: Math.max(0, left ?? 0), needed: 1, status: p.supplierStatus, quantity: p.supplierQty, at: p.confirmedAt })),
  shape: p.shape && p.shape in SHAPES ? p.shape : "block", w: p.widthMm ?? 600, d: p.depthMm ?? 600, h: p.heightMm ?? 600,
});

export type Standard = { category: string; picks: { level: Level; chosen: boolean; left: number | null; p: Showcase }[] };
/**
 * One product to offer first at each price level of a category. The studio's own
 * choice wins. Otherwise it is found among the most common kind of product there:
 * near the 15th, 50th and 85th percentile of price, preferring what is in stock.
 */
export async function standards(studioId: string, wanted: string[]): Promise<Standard[]> {
  if (!wanted.length) return [];
  const list = sql.join([...new Set(wanted)].map((c) => sql`${c}`), sql`, `);
  const found = await db.execute<{ id: string; category: string; level: Level; chosen: boolean; stock: string | null }>(sql`
    with shown as (
      select id, category, shape, unit, price_fils, standard, reorder_at, count(*) over (partition by category, shape, unit) as alike
      from products where studio_id = ${studioId} and active and showcase and not labour and category in (${list}) and ${canSell}
    ), common as (
      select *, dense_rank() over (partition by category order by alike desc, shape, unit) as kind from shown
    ), ranked as (
      select *, percent_rank() over (partition by category order by price_fils) as pct,
        case when reorder_at is null then null else (select coalesce(sum(m.quantity), 0) from stock_moves m where m.product_id = common.id) end as stock
      from common where kind = 1 or standard is not null
    ), levels (level, at) as (values ('budget', 0.15), ('mid', 0.5), ('premium', 0.85))
    select distinct on (r.category, l.level) r.category, l.level, r.id, r.standard is not distinct from l.level as chosen, r.stock
    from ranked r cross join levels l
    where r.standard is null and r.kind = 1 or r.standard = l.level
    order by r.category, l.level, (r.standard is not distinct from l.level) desc, abs(r.pct - l.at) - case when r.stock > 0 then 0.12 else 0 end, r.id`);
  const rows = [...found];
  const byId = new Map((rows.length ? await db.select().from(products).where(inArray(products.id, rows.map((r) => r.id))) : []).map((p) => [p.id, p]));
  return [...new Set(wanted)].flatMap((category) => {
    const used = new Set<string>();
    const picks = LEVELS.flatMap((level) => {
      const r = rows.find((x) => x.category === category && x.level === level);
      const p = r && byId.get(r.id);
      // A small category can have one product for two levels: show it once.
      if (!p || used.has(p.id)) return [];
      used.add(p.id);
      const left = r.stock == null ? null : Number(r.stock);
      return [{ level, chosen: r.chosen, left, p: showcase(p, left) }];
    });
    return picks.length ? [{ category, picks }] : [];
  });
}

/** Stand-ins for the pieces of a room, themselves included: same category and kind, about the same size. */
export async function standIns(studioId: string, productIds: string[], costs: boolean): Promise<Alts> {
  const ids = [...new Set(productIds)].slice(0, 60);
  if (!ids.length) return {};
  const own = await db.select().from(products).where(and(eq(products.studioId, studioId), inArray(products.id, ids)));
  const near = (col: typeof products.widthMm | typeof products.depthMm | typeof products.heightMm, v: number | null) => (v ? sql`${col} between ${Math.floor(v * 0.75)} and ${Math.ceil(v * 1.2)}` : undefined);
  const groups = await Promise.all(own.map(async (p) => {
    const rows = p.category && p.shape
      ? await db.select().from(products).where(and(eq(products.studioId, studioId), products.active, products.showcase, eq(products.category, p.category), eq(products.shape, p.shape), eq(products.unit, p.unit), near(products.widthMm, p.widthMm), near(products.depthMm, p.depthMm), near(products.heightMm, p.heightMm))).orderBy(asc(products.priceFils), asc(products.id)).limit(200)
      : [];
    // Evenly from cheap to dear, always with the piece itself and everything on the shelf.
    const step = Math.max(1, rows.length / 14);
    const even = new Set(Array.from({ length: Math.min(rows.length, 14) }, (_, n) => rows[Math.min(rows.length - 1, Math.round(n * step))].id).concat(rows.at(-1)?.id ?? []));
    return { p, rows: [p, ...rows.filter((r) => r.id !== p.id && (even.has(r.id) || r.reorderAt != null)).slice(0, 24)] };
  }));
  const stock = await onHand(db, [...new Set(groups.flatMap((g) => g.rows.filter((r) => r.reorderAt != null).map((r) => r.id)))]);
  return Object.fromEntries(groups.map(({ p, rows }) => [p.id, rows.map((r) => ({
    id: r.id, name: r.name, shape: r.shape && r.shape in SHAPES ? r.shape : "block", w: r.widthMm ?? 600, d: r.depthMm ?? 600, h: r.heightMm ?? 600, left: r.reorderAt == null ? null : (stock.get(r.id) ?? 0), costFils: costs ? r.costFils : 0, priceFils: r.priceFils,
  }))]));
}

/** The studio's services, A to Z. Selling prices only. */
export const services = (studioId: string) =>
  db.select({ id: products.id, name: products.name, category: products.category, description: products.description, unit: products.unit, priceFils: products.priceFils }).from(products).where(and(eq(products.studioId, studioId), products.active, products.labour)).orderBy(asc(products.name)).limit(1_000);

export async function categories(studioId: string, placeable = false) {
  const shown = and(placeable ? canPlace : undefined, eq(products.studioId, studioId), products.active, products.showcase, isNotNull(products.category));
  const groups = db.$with("groups").as(db.select({ category: products.category, n: count().as("n"), from: sql<string>`min(${products.priceFils})`.as("lowest"), image: sql<string | null>`min(${products.imageUrl})`.as("image") }).from(products).where(shown).groupBy(products.category));
  // The first product of each category stands for it.
  const first = db
    .select({ shape: products.shape, name: products.name, size: sql<string>`concat_ws(',', ${products.widthMm}, ${products.depthMm}, ${products.heightMm})`.as("size") })
    .from(products)
    .where(and(shown, eq(products.category, groups.category)))
    .orderBy(asc(products.name))
    .limit(1)
    .as("first");
  const rows = await db.with(groups).select({ category: groups.category, n: groups.n, from: groups.from, image: groups.image, shape: first.shape, name: first.name, size: first.size }).from(groups).crossJoinLateral(first);
  return rows.map((r) => {
    const cover = COVERS[r.category!];
    const [w, d, h] = cover ? [cover.w, cover.d, cover.h] : (r.size || "").split(",").map((x) => Number(x) || 600);
    return { name: r.category!, cover: cover ? r.category! : r.name, count: r.n, shape: cover?.shape ?? (r.shape && r.shape in SHAPES ? r.shape : "block"), image: r.image, w, d, h, fromFils: Number(r.from) };
  }).sort((a, b) => categoryRank(a.name) - categoryRank(b.name));
}

// Suggestions ------------------------------------------------------------------

export type Pick = { id: string; name: string; image: string | null; shape: string; w: number; d: number; h: number; spec: string | null; trade: Trade; labour: boolean; unit: string; priceFils: number; costFils: number; often: boolean };
export type Suggestion = { room: string; category: string; quantity: number; because: string; picks: Pick[] };
/** What goes with what is already there. The studio's own favourites come first. Costs are 0 unless asked for. */
export async function suggest(studioId: string, bought: { room: string; productId: string; quantity: number }[], costs: boolean, limit = 8, level?: Level): Promise<Suggestion[]> {
  const ids = [...new Set(bought.map((b) => b.productId))].slice(0, 200);
  if (!ids.length) return [];
  const known = new Map((await db.select({ id: products.id, category: products.category, name: products.name }).from(products).where(and(eq(products.studioId, studioId), inArray(products.id, ids)))).map((p) => [p.id, p]));
  const wants = goesWith(bought.flatMap((b) => (known.has(b.productId) ? [{ ...b, category: known.get(b.productId)!.category, name: known.get(b.productId)!.name }] : [])), limit);
  if (!wants.length) return [];
  const show = and(eq(products.studioId, studioId), products.active, products.showcase, canSell);
  const favourites = await db
    .select({ p: products, n: count() })
    .from(quotationLines)
    .innerJoin(quotations, eq(quotations.id, quotationLines.quotationId))
    .innerJoin(products, eq(products.id, quotationLines.productId))
    .where(and(eq(quotations.studioId, studioId), show, inArray(products.category, [...new Set(wants.map((w) => w.category))])))
    .groupBy(products.id)
    .having(sql`count(distinct ${quotations.leadId}) > 1`)
    .orderBy(desc(count()))
    .limit(60);
  const found = await Promise.all(
    wants.map(async (w): Promise<Suggestion> => {
      const words = w.words.split(" ").filter(Boolean);
      const fits = (p: { search: string | null }) => words.every((x) => p.search?.includes(x));
      const rows = await db
        .select()
        .from(products)
        .where(and(show, eq(products.category, w.category), ...words.map((x) => sql`${products.search} like ${`%${x}%`}`)))
        .orderBy(asc(products.name))
        .limit(60);
      const liked = favourites.filter((f) => f.p.category === w.category && fits(f.p)).slice(0, 2).map((f) => f.p);
      // One size of each model, from the middle of its range.
      const models = [...Map.groupBy(rows, (p) => p.description ?? p.name).values()].map((g) => g[Math.floor((g.length - 1) / 2)]);
      // The customer's price level comes first, then the rest from near to far.
      if (level) {
        const order = [...models].sort((a, b) => a.priceFils - b.priceFils);
        const at = order[Math.round((order.length - 1) * { budget: 0.15, mid: 0.5, premium: 0.85 }[level])]?.priceFils ?? 0;
        models.sort((a, b) => Math.abs(a.priceFils - at) - Math.abs(b.priceFils - at));
      }
      const picks = [...liked, ...models.filter((m) => !liked.some((l) => l.id === m.id || (l.description && l.description === m.description)))].filter((p) => !ids.includes(p.id)).slice(0, 4);
      return {
        room: w.room, category: w.category, quantity: w.quantity, because: w.because,
        picks: picks.map((p) => ({
          id: p.id, name: p.name, image: p.imageUrl, shape: p.shape && p.shape in SHAPES ? p.shape : "block", w: p.widthMm ?? 600, d: p.depthMm ?? 600, h: p.heightMm ?? 600,
          spec: p.spec, trade: p.trade, labour: p.labour, unit: p.unit, priceFils: p.priceFils, costFils: costs ? p.costFils : 0, often: liked.includes(p),
        })),
      };
    }),
  );
  return found.filter((f) => f.picks.length);
}

/** The furniture the space planner works with, as this studio sells it. */
export const plannerPieces = (studioId: string) => piecesOf(studioId, PLANNER_CODES);
const piecesOf = async (studioId: string, codes: string[]) =>
  (await db.select({ id: products.id, code: products.code, name: products.name, shape: products.shape, w: products.widthMm, d: products.depthMm, h: products.heightMm, priceFils: products.priceFils }).from(products).where(and(eq(products.studioId, studioId), products.active, inArray(products.code, codes))))
    .map((p) => ({ ...p, code: p.code!, shape: p.shape ?? "block", w: p.w ?? 600, d: p.d ?? 600, h: p.h ?? 600 }));
export const latestRates = async (studioId: string, tx: Tx | typeof db = db) => (await tx.select({ rates: rooms.rates }).from(rooms).where(eq(rooms.studioId, studioId)).orderBy(desc(rooms.createdAt)).limit(1))[0]?.rates ?? DEFAULT_RATES;
/** Everything the planner needs to plan, draw and price in the browser. Selling prices only. */
export const plannerKit = (studioId: string) => kitOf(studioId, PLANNER_CODES);
export type Kit = Awaited<ReturnType<typeof kitOf>>;
/** The same for the ready sets. */
export const setKit = (studioId: string) => kitOf(studioId, SET_CODES);
/** And for sets joined into one space, with the walls between them. */
export const spaceKit = (studioId: string) => kitOf(studioId, SPACE_CODES);
/** Every ready set as people usually buy it, with its price. A studio that sells none of the pieces doesn't see it. */
export function usualSets(kit: Kit) {
  const byId: Mats = Object.fromEntries(kit.mats.map((m) => [m.id, m]));
  const find = finisher(kit.mats);
  return SET_KEYS.flatMap((key) => {
    const plain = setRoom(choice(key), kit.pieces);
    if (!plain.data.items.length) return [];
    // A pale floor, so wooden furniture stands out in the small picture.
    const data = { ...applyLook(plain.data, LOOKS.oak, "mid", find), floor: null };
    const cheap = Object.keys(setInfo(key).types).map((type) => setRoom(choice(key, { type, level: "budget", n: Object.fromEntries(Object.entries(setInfo(key).asks).map(([k, a]) => [k, a.min])) }), kit.pieces).data).filter((d) => d.items.length).map((d) => priceRoom(d, byId, kit.rates, kit.prices).priceFils);
    return [{ key, data, fromFils: Math.min(...cheap) }];
  });
}
async function kitOf(studioId: string, codes: string[]) {
  const [mats, pieces, rates] = await Promise.all([listMaterials(studioId), piecesOf(studioId, codes), latestRates(studioId)]);
  return { ...sellingRates(mats, rates), pieces: pieces.map(({ priceFils: _, ...p }) => (void _, p)), prices: Object.fromEntries(pieces.map((p) => [p.id, { costFils: 0, priceFils: p.priceFils }])) };
}
/** Furnished layouts for a kind of customer, at the size of their space, from the studio's own products and prices. */
export async function suggestRooms(studioId: string, segment: Segment, level: Level, areaSqm?: number | null, limit = 3) {
  const { mats, rates, pieces, prices } = await plannerKit(studioId);
  if (pieces.length < PLANNER_CODES.length / 3) return [];
  const byId: Mats = Object.fromEntries(mats.map((m) => [m.id, m]));
  const find = finisher(mats);
  const who = segmentInfo(segment);
  const styles = Object.entries(spaceInfo(SPACE_OF[segment]).styles);
  return Array.from({ length: limit }, (_, n) => {
    const [style, { label, hint }] = styles[n % styles.length];
    const again = n >= styles.length;
    const look = who.looks[n % who.looks.length];
    const first = briefFor(segment, areaSqm, style);
    // With fewer layouts than places to show them, the last one gets the other kind of walls.
    const brief: Brief = again ? { ...first, curved: !first.curved, dividers: first.dividers === "glass" ? "slats" : "glass" } : first;
    const { data: plain, missing } = planSpace(brief, pieces);
    const data = mats.length ? applyLook(plain, LOOKS[look], level, find) : plain;
    const used = usedMaterials(data);
    return { key: `${style}${n}`, brief, style, look, level, lookLabel: LOOKS[look].label, label: again ? `${label}, ${brief.curved ? "curved" : "straight"}` : label, hint, data, missing, facts: planFacts(data), mats: mats.filter((m) => used.has(m.id)), priceFils: priceRoom(data, byId, rates, prices).priceFils };
  });
}

// Rooms ------------------------------------------------------------------------

/** Turns a ready-made scene into a room with the studio's own products and materials. */
export function buildScene(key: SceneKey, mats: Mat[], items: (typeof products.$inferSelect)[]): RoomData {
  const s = SCENE_DATA[key];
  const mat = (code?: string) => mats.find((m) => m.code === code)?.id ?? null;
  const [w, d, h] = s.room;
  const data: RoomData = { room: { w, d, h }, floor: mat(s.floor), walls: mat(s.walls), priceFinishes: false, carcass: mat("B100"), worktop: mat(s.worktop), sheet: { l: 2800, w: 2070, kerf: 4, trim: 10 }, units: [], items: [] };
  for (const [kind, width, wall, material, extra] of s.units ?? []) {
    const u = newUnit(data, kind, wall, { w: width, finish: mat(material), ...extra });
    data.units.push(extra?.x == null ? { ...u, x: afterLast(data, u) } : u);
  }
  for (const [code, x, z, turn = 0, material] of s.items) {
    const p = items.find((i) => i.code === code);
    if (!p) continue;
    data.items.push(newItem(data, { id: p.id, name: p.name, shape: p.shape ?? "block", w: p.widthMm ?? 600, d: p.depthMm ?? 600, h: p.heightMm ?? 600 }, { x, z, turn, finish: mat(material) }));
  }
  return data;
}
/** Right after the last cabinet of its own height on the same wall. */
function afterLast(d: RoomData, u: RoomData["units"][number]) {
  const row = d.units.filter((o) => o.wall === u.wall && (o.kind === "wall") === (u.kind === "wall"));
  return row.length ? Math.max(...row.map((o) => o.x + o.w)) : freeX(d, u);
}

export async function createRoom(actor: Actor, input: { name: string; leadId: string | null; scene: SceneKey; brief?: Brief | null; set?: Chosen | null; space?: ChosenSpace | null; productId?: string | null; finish?: string | null; extras?: RoomData["items"][number]["extras"]; look?: LookKey | null; level?: Level | null }) {
  if (!canDesign(actor)) fail("Your role can't do that");
  const codes = [...new Set(SCENE_DATA[input.scene].items.map(([c]) => c))];
  const [mats, items, [last]] = await Promise.all([
    listMaterials(actor.studioId),
    codes.length ? db.select().from(products).where(and(eq(products.studioId, actor.studioId), inArray(products.code, codes))) : [],
    db.select({ rates: rooms.rates }).from(rooms).where(eq(rooms.studioId, actor.studioId)).orderBy(desc(rooms.createdAt)).limit(1),
  ]);
  const plain = input.space ? await spaceData(actor.studioId, input.space, mats) : input.set ? await dressed(actor.studioId, input.set, mats) : input.brief ? planSpace(input.brief, await plannerPieces(actor.studioId)).data : buildScene(input.scene, mats, items);
  const data = input.look && !input.set && !input.space ? applyLook(plain, LOOKS[input.look], input.level ?? "mid", finisher(mats)) : plain;
  if (input.productId) {
    const { rows: [p] } = await browseProducts(actor.studioId, { id: input.productId });
    const own = (id: string | null | undefined) => (id && mats.some((m) => m.id === id) ? id : null);
    if (p) data.items.push(newItem(data, p, { finish: own(input.finish), ...(input.extras && Object.values(input.extras).some(Boolean) && { extras: Object.fromEntries(Object.entries(input.extras).map(([k, v]) => [k, own(v)])) }) }));
  }
  return db.transaction(async (tx) => {
    if (input.leadId) await mine(tx, actor, input.leadId);
    const [row] = await tx
      .insert(rooms)
      .values({ studioId: actor.studioId, leadId: input.leadId, name: input.name, data, rates: last?.rates ?? DEFAULT_RATES, token: newToken(), createdById: actor.userId })
      .returning({ id: rooms.id });
    if (input.leadId) await log(tx, actor.studioId, input.leadId, actor.userId, `Started the 3D room "${input.name}"`);
    return row.id;
  });
}

/** A ready set with its colours. */
export type Chosen = Choice & { look: LookKey };
async function dressed(studioId: string, c: Chosen, mats: Mat[]): Promise<RoomData> {
  const { data } = setRoom(c, await piecesOf(studioId, SET_CODES));
  if (!data.items.length) fail("Your catalogue doesn't have the pieces of this set");
  return mats.length ? applyLook(data, LOOKS[c.look], c.level, finisher(mats)) : data;
}
export async function addSet(actor: Actor, roomId: string, c: Chosen) {
  if (!canDesign(actor)) fail("Your role can't do that");
  const set = await dressed(actor.studioId, c, await listMaterials(actor.studioId));
  await db.transaction(async (tx) => {
    const { room } = await lockRoom(tx, actor, roomId);
    if (room.chosenAt) fail("The client has chosen this room. Make a copy to change it.");
    const { data, fits } = addToRoom(room.data, set);
    if (!fits) fail("There isn't enough free floor in that room. Choose a smaller set, or make the room bigger first.");
    if (data.items.length > 450) fail("That room is full");
    await tx.update(rooms).set({ data, updatedAt: new Date(Math.max(Date.now(), room.updatedAt.getTime() + 1)) }).where(eq(rooms.id, roomId));
  });
}
/** Puts a set straight into the client's quotation, as many times as they need it. */
export async function quoteSet(actor: Actor, leadId: string, c: Chosen, name: string, copies: number) {
  if (!SALES_DESK.includes(actor.role) && !can(actor.role, "price_quotes")) fail("Your role can't do that");
  const data = await dressed(actor.studioId, c, await listMaterials(actor.studioId));
  const rates = await latestRates(actor.studioId);
  return db.transaction(async (tx) => {
    const lead = await mine(tx, actor, leadId);
    if (lead.stage === "lost") fail("This lead is marked as lost. Reopen it first.");
    const room = freeName(name, await quotedRooms(tx, leadId));
    const lines = (await roomLines(tx, { studioId: actor.studioId, data, rates, name: room })).map((l) => ({ ...l, quantity: l.quantity * copies }));
    const q = await quoteFromRoom(tx, lead, actor.userId, room, lines, "ready set");
    if (!q.added) fail("This lead's quotation is already finished. Start a new version of it first.");
    return q.id;
  });
}

/** Several sets that make up one space. */
export type ChosenSpace = { rows: SpaceRow[]; level: Level; look: LookKey; size: { w: number; d: number } | null };
async function spaceData(studioId: string, s: ChosenSpace, mats: Mat[]): Promise<RoomData> {
  const { data, why } = joinSets(s.rows, s.level, await piecesOf(studioId, SPACE_CODES), s.size);
  if (!data) fail(why ?? "These sets don't fit in one 3D room");
  return mats.length ? applyLook(data, LOOKS[s.look], s.level, finisher(mats)) : data;
}
/** Every set as its own part of the client's quotation, and the walls between them as one more. */
export async function quoteSpace(actor: Actor, leadId: string, s: ChosenSpace, name: string) {
  if (!SALES_DESK.includes(actor.role) && !can(actor.role, "price_quotes")) fail("Your role can't do that");
  const [mats, pieces, rates] = await Promise.all([listMaterials(actor.studioId), piecesOf(actor.studioId, SPACE_CODES), latestRates(actor.studioId)]);
  const { walls } = joinSets(s.rows, s.level, pieces, s.size);
  return db.transaction(async (tx) => {
    const lead = await mine(tx, actor, leadId);
    if (lead.stage === "lost") fail("This lead is marked as lost. Reopen it first.");
    const taken = await quotedRooms(tx, leadId);
    const lines: QuoteLineInput[] = [];
    const add = async (label: string, data: RoomData, many: number) => {
      const room = freeName(label, taken);
      taken.push(room);
      lines.push(...(await roomLines(tx, { studioId: actor.studioId, data, rates, name: room })).map((l) => ({ ...l, quantity: l.quantity * many })));
    };
    for (const r of s.rows) {
      const { data } = setRoom(choice(r.key, { ...r, level: s.level }), pieces);
      if (data.items.length) await add(r.name, mats.length ? applyLook(data, LOOKS[s.look], s.level, finisher(mats)) : data, r.many);
    }
    if (walls?.partitions?.length) await add("Partitions and doors", walls, 1);
    if (!lines.length) fail("Your catalogue doesn't have the pieces of these sets");
    const q = await quoteFromRoom(tx, lead, actor.userId, freeName(name, taken), lines, "space");
    if (!q.added) fail("This lead's quotation is already finished. Start a new version of it first.");
    return q.id;
  });
}

async function mine(tx: Tx, actor: Actor, leadId: string) {
  const lead = await leadFor(tx, actor, leadId);
  if (!can(actor.role, "view_all_quotes") && !ownLead(actor, lead)) fail("Lead not found");
  return lead;
}
/** A salesperson sees rooms on their own leads and rooms that belong to no lead. */
export async function listRooms(actor: Actor, leadId?: string) {
  const own = can(actor.role, "view_all_quotes") ? undefined : or(sql`${rooms.leadId} is null`, ownLeads(actor));
  return db
    .select({ id: rooms.id, name: rooms.name, leadId: rooms.leadId, lead: leads.title, updatedAt: rooms.updatedAt, sharedAt: rooms.sharedAt, viewedAt: rooms.viewedAt, chosenAt: rooms.chosenAt, chosenBy: rooms.chosenBy, items: sql<number>`(jsonb_array_length(${rooms.data}->'items') + jsonb_array_length(${rooms.data}->'units'))::int` })
    .from(rooms)
    .leftJoin(leads, eq(leads.id, rooms.leadId))
    .where(and(eq(rooms.studioId, actor.studioId), own, leadId ? eq(rooms.leadId, leadId) : undefined))
    .orderBy(desc(rooms.updatedAt))
    .limit(100);
}
export async function getRoom(actor: Actor, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [row] = await db.select({ room: rooms, lead: leads }).from(rooms).leftJoin(leads, eq(leads.id, rooms.leadId)).where(and(eq(rooms.id, id), eq(rooms.studioId, actor.studioId)));
  if (!row || (row.lead && !can(actor.role, "view_all_quotes") && !ownLead(actor, row.lead))) return null;
  return row;
}

/** Live prices of every product in the room. */
export async function productPrices(tx: Tx | typeof db, studioId: string, data: RoomData): Promise<Record<string, Goods>> {
  const ids = usedProducts(data);
  if (!ids.length) return {};
  const rows = await tx.select({ id: products.id, name: products.name, unit: products.unit, costFils: products.costFils, priceFils: products.priceFils }).from(products).where(and(eq(products.studioId, studioId), inArray(products.id, ids)));
  return Object.fromEntries(rows.map(({ id, ...p }) => [id, p]));
}
/** What the browser needs to draw and price a room. Without `costs`, selling prices only. */
export async function roomView(room: typeof rooms.$inferSelect, costs: boolean) {
  const t = room.data.tiling, chosen = room.data.parts;
  const [mats, prices, parts] = await Promise.all([
    listMaterials(room.studioId, [...usedMaterials(room.data)]), productPrices(db, room.studioId, room.data),
    partsBy(inArray(products.id, [t?.floor?.grout, t?.walls?.grout, chosen?.handle, chosen?.skirting, chosen?.cornice].filter((x): x is string => !!x)), room.studioId, costs),
  ]);
  const known: Parts = Object.fromEntries(parts.map((p) => [p.id, p]));
  if (costs) return { mats, rates: room.rates, prices, parts: known };
  return { ...sellingRates(mats, room.rates), prices: Object.fromEntries(Object.entries(prices).map(([id, p]) => [id, { ...p, costFils: 0 }])), parts: known };
}
async function partsBy(where: SQL | undefined, studioId: string, costs: boolean): Promise<Part[]> {
  const rows = await db.select().from(products).where(and(eq(products.studioId, studioId), where)).orderBy(asc(products.name)).limit(1_500);
  const stock = await onHand(db, rows.filter((p) => p.reorderAt != null).map((p) => p.id));
  return rows.map((p) => ({ id: p.id, name: p.name, ...partLook(p.name, p.category), w: p.widthMm ?? 160, h: p.heightMm ?? 100, unit: p.unit, left: p.reorderAt == null ? null : (stock.get(p.id) ?? 0), priceFils: p.priceFils, costFils: costs ? p.costFils : 0 }));
}
/** Every grout, handle, skirting or cornice the studio sells. */
export const partOptions = (studioId: string, kind: PartKind, costs: boolean) => {
  const { category, word } = PART_FROM[kind];
  return partsBy(and(products.active, eq(products.category, category), word ? sql`${products.search} like ${`%${word}%`}` : undefined), studioId, costs);
};
export type RoomView = Awaited<ReturnType<typeof roomView>>;

/** Every material and product in a room must belong to the studio. */
async function checkOwned(tx: Tx, studioId: string, data: RoomData) {
  const used = [...usedMaterials(data)];
  if (used.length && (await tx.select({ id: materials.id }).from(materials).where(and(eq(materials.studioId, studioId), inArray(materials.id, used)))).length !== used.length) fail("One of the materials no longer exists");
  if (Object.keys(await productPrices(tx, studioId, data)).length !== usedProducts(data).length) fail("One of the products no longer exists");
}
async function lockRoom(tx: Tx, actor: Actor, id: string) {
  const [ref] = await tx.select({ leadId: rooms.leadId }).from(rooms).where(and(eq(rooms.id, id), eq(rooms.studioId, actor.studioId)));
  if (!ref) fail("Room not found");
  // Lead first, as everywhere.
  const lead = ref.leadId ? await mine(tx, actor, ref.leadId) : null;
  const [room] = await tx.select().from(rooms).where(eq(rooms.id, id)).for("update");
  return { room, lead };
}

export async function saveRoom(actor: Actor, id: string, seen: string, input: { name: string; data: RoomData; rates?: MakingRates }) {
  if (!canDesign(actor)) fail("Your role can't do that");
  if (input.rates) need(actor, "price_quotes");
  return db.transaction(async (tx) => {
    const { room } = await lockRoom(tx, actor, id);
    if (room.updatedAt.toISOString() !== seen) fail("Someone else changed this room. Reload the page to see it.");
    if (room.chosenAt) fail("The client has chosen this room. Make a copy to change it.");
    await checkOwned(tx, actor.studioId, input.data);
    const updatedAt = new Date(Math.max(Date.now(), room.updatedAt.getTime() + 1));
    await tx.update(rooms).set({ ...input, updatedAt }).where(eq(rooms.id, id));
    return updatedAt.toISOString();
  });
}
/** What the client wants to spend on this room. Kept from the client. */
export async function setRoomBudget(actor: Actor, id: string, budgetFils: number | null) {
  if (!canDesign(actor)) fail("Your role can't do that");
  await db.transaction(async (tx) => {
    await lockRoom(tx, actor, id);
    await tx.update(rooms).set({ budgetFils }).where(eq(rooms.id, id));
  });
}
export async function setRoomLead(actor: Actor, id: string, leadId: string | null) {
  await db.transaction(async (tx) => {
    if (leadId) await mine(tx, actor, leadId);
    await lockRoom(tx, actor, id);
    await tx.update(rooms).set({ leadId }).where(eq(rooms.id, id));
  });
}
export async function copyRoom(actor: Actor, id: string) {
  if (!canDesign(actor)) fail("Your role can't do that");
  return db.transaction(async (tx) => {
    const { room } = await lockRoom(tx, actor, id);
    const [row] = await tx.insert(rooms).values({ studioId: room.studioId, leadId: room.leadId, name: `${room.name.slice(0, 110)} (copy)`, data: room.data, rates: room.rates, token: newToken(), createdById: actor.userId }).returning({ id: rooms.id });
    return row.id;
  });
}
export async function deleteRoom(actor: Actor, id: string) {
  if (!canDesign(actor)) fail("Your role can't do that");
  await db.transaction(async (tx) => {
    const { room } = await lockRoom(tx, actor, id);
    if (room.chosenAt) fail("The client has chosen this room, so it is kept with the lead.");
    await tx.delete(rooms).where(eq(rooms.id, id));
  });
}
export async function shareRoom(actor: Actor, id: string, on: boolean) {
  if (!canDesign(actor)) fail("Your role can't do that");
  await db.transaction(async (tx) => {
    const { room, lead } = await lockRoom(tx, actor, id);
    if (on && !lead) fail("Choose the client's lead first, so their answer has somewhere to go");
    // A new address each time, so an old link stays closed.
    await tx.update(rooms).set(on ? { sharedAt: room.sharedAt ?? new Date() } : { sharedAt: null, token: newToken() }).where(eq(rooms.id, id));
    if (on && !room.sharedAt) await log(tx, actor.studioId, lead!.id, actor.userId, `Shared the 3D room "${room.name}" with the client`);
  });
}

/** Priced lines for the quotation, always from the studio's own rates. */
export async function roomLines(tx: Tx, room: { studioId: string; data: RoomData; rates: MakingRates; name: string }): Promise<QuoteLineInput[]> {
  const mats: Mats = Object.fromEntries((await listMaterials(room.studioId, [...usedMaterials(room.data)], tx)).map((m) => [m.id, m]));
  const { lines } = priceRoom(room.data, mats, room.rates, await productPrices(tx, room.studioId, room.data));
  const trades = new Map((await tx.select({ id: products.id, trade: products.trade }).from(products).where(inArray(products.id, lines.map((l) => l.productId).filter((x): x is string => !!x).concat("00000000-0000-0000-0000-000000000000")))).map((p) => [p.id, p.trade]));
  return lines.map((l) => ({
    productId: l.productId, room: room.name, name: l.name, spec: l.spec || null, labour: false, optional: false, unit: l.unit, quantity: l.quantity, costFils: l.costFils, priceFils: l.priceFils,
    trade: l.kind === "unit" ? "joinery" : l.kind === "item" ? (trades.get(l.productId!) ?? "furniture") : l.key === "floor" ? "flooring" : l.key === "ceiling" ? "ceilings" : l.key === "walls" ? "painting" : "stone_tile",
  }));
}
export async function quoteRoom(actor: Actor, id: string) {
  if (!SALES_DESK.includes(actor.role) && !can(actor.role, "price_quotes")) fail("Your role can't do that");
  return db.transaction(async (tx) => {
    const { room, lead } = await lockRoom(tx, actor, id);
    if (!lead) fail("Choose the client's lead first");
    if (lead.stage === "lost") fail("This lead is marked as lost. Reopen it first.");
    const lines = await roomLines(tx, room);
    if (!lines.length) fail("The room is empty");
    const q = await quoteFromRoom(tx, lead, actor.userId, room.name, lines);
    if (!q.added) fail("This lead's quotation is already finished. Start a new version of it first.");
    await tx.update(rooms).set({ quotationId: q.id }).where(eq(rooms.id, id));
    return q.id;
  });
}

// The client's side ---------------------------------------------------------------

export async function roomByToken(token: string) {
  const [room] = await db.select().from(rooms).where(eq(rooms.token, token));
  return room?.sharedAt ? room : null;
}
export async function roomOpened(token: string) {
  const [room] = await db.update(rooms).set({ viewedAt: new Date() }).where(and(eq(rooms.token, token), isNotNull(rooms.sharedAt), sql`${rooms.viewedAt} is null`)).returning();
  if (!room?.leadId) return;
  await db.transaction(async (tx) => {
    const [lead] = await tx.select().from(leads).where(eq(leads.id, room.leadId!));
    await notify(tx, room.studioId, [lead.ownerId, room.createdById], null, { title: `${lead.title} is looking at the 3D room`, detail: room.name, href: `/experience/rooms/${room.id}` });
    await onOpened(tx, lead, "the 3D room", room.id);
  });
}
/** The client says yes to the room as it is on their screen. It goes straight into a quotation, at the studio's prices. */
export async function chooseRoom(token: string, input: { name: string; data: RoomData }) {
  await db.transaction(async (tx) => {
    const [ref] = await tx.select({ leadId: rooms.leadId }).from(rooms).where(and(eq(rooms.token, token), isNotNull(rooms.sharedAt)));
    if (!ref?.leadId) fail("This room is no longer shared. Please ask your designer for a new link.");
    const [lead] = await tx.select().from(leads).where(eq(leads.id, ref.leadId)).for("no key update");
    const [room] = await tx.select().from(rooms).where(eq(rooms.token, token)).for("update");
    if (!room?.sharedAt) fail("This room is no longer shared. Please ask your designer for a new link.");
    if (room.chosenAt) fail("This room has already been chosen. Thank you.");
    await checkOwned(tx, room.studioId, input.data);
    const chosen = { ...room, data: { ...input.data, priceFinishes: room.data.priceFinishes, sheet: room.data.sheet } };
    const lines = await roomLines(tx, chosen);
    if (!lines.length) fail("The room is empty");
    const q = lead.stage === "lost" || lead.stage === "won" ? null : await quoteFromRoom(tx, lead, null, room.name, lines);
    await tx.update(rooms).set({ data: chosen.data, chosenAt: new Date(), chosenBy: input.name, updatedAt: new Date(), quotationId: q?.added ? q.id : room.quotationId }).where(eq(rooms.id, room.id));
    await log(tx, room.studioId, lead.id, null, `${input.name} chose the 3D room "${room.name}"`);
    await notify(tx, room.studioId, [lead.ownerId, room.createdById], null, { title: `${input.name} chose their room`, detail: q?.added ? `${lead.title}: the quotation is being priced` : lead.title, href: q?.added ? `/quotes/${q.id}` : `/experience/rooms/${room.id}` });
  });
}
/** The room behind a quotation, for its public page. */
export async function roomOfQuote(quotationId: string) {
  const [r] = await db.select({ token: rooms.token }).from(rooms).where(and(eq(rooms.quotationId, quotationId), isNotNull(rooms.sharedAt))).orderBy(desc(rooms.updatedAt)).limit(1);
  return r?.token ?? null;
}
