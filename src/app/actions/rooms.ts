"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireStudio } from "@/lib/auth";
import type { MakingRates, RoomData } from "@/lib/cabinet";
import { DEMO_LIMIT, isDemo } from "@/lib/demo-account";
import { formAmount, formInt } from "@/lib/form-values";
import { SCENES, type SceneKey } from "@/lib/library";
import { LEVELS, LOOK_KEYS, type Alts } from "@/lib/levels";
import { libraryMaterials } from "@/lib/library-full";
import { AVAILABILITY, MATERIAL_KINDS, PATTERNS, readMaterials } from "@/lib/materials";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import { briefSchema, ratesSchema, roomSchema } from "@/lib/room-schema";
import { spaceInfo, type Brief } from "@/lib/planner";
import * as svc from "@/lib/room-service";
import { choice, isSet, setInfo, type SetKey } from "@/lib/sets";
import { PART_KINDS, type Part } from "@/lib/parts";
import { can } from "@/lib/roles";
import { askSuppliers } from "@/lib/supplier-link";
import type { Showcase } from "@/lib/room-service";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import type { FormState } from "./auth";

const id = z.string().uuid("Something went wrong. Reload the page and try again.");
const maybeId = z.union([z.literal(""), z.null(), z.undefined(), id]).transform((v) => v || null);
const text = (label: string, max = 200) => z.string({ error: `Enter ${label}` }).trim().min(1, `Enter ${label}`).max(max, "That text is too long");

async function caught<T>(work: () => Promise<T>): Promise<{ value: T } | { error: string }> {
  const said = async (error: string) => ({ error: readable(await tongue(), error) });
  try {
    return { value: await work() };
  } catch (e) {
    if (e instanceof ProcurementError) return said(e.message);
    if (e instanceof z.ZodError) return said(e.issues[0].message);
    throw e;
  }
}
async function run<T>(work: (actor: Actor) => Promise<T>) {
  const actor = actorOf(await requireStudio());
  const r = await caught(() => work(actor));
  if ("value" in r) revalidatePath("/", "layout");
  return r;
}

export async function createRoom(_: FormState, fd: FormData): Promise<FormState> {
  const r = await run((actor) => {
    let brief: Brief | null = null;
    if (fd.get("brief")) {
      try {
        brief = briefSchema.parse(JSON.parse(String(fd.get("brief")).slice(0, 5_000)));
      } catch (e) {
        if (e instanceof SyntaxError) throw new ProcurementError("Plan the space again");
        throw e;
      }
    }
    return svc.createRoom(actor, {
      name: text("a name", 120).parse(String(fd.get("name") ?? "").trim() || (brief && spaceInfo(brief.kind).label) || SCENES[(fd.get("scene") as SceneKey) ?? "empty"]?.label),
      leadId: maybeId.parse(fd.get("leadId")),
      scene: z.enum(Object.keys(SCENES) as [SceneKey, ...SceneKey[]]).parse(fd.get("scene") ?? "empty"),
      brief,
      productId: maybeId.parse(fd.get("productId")),
      finish: maybeId.parse(fd.get("finish")),
      extras: { cushion: maybeId.parse(fd.get("cushion")), second: maybeId.parse(fd.get("second")), legs: maybeId.parse(fd.get("legs")) },
      look: z.enum(LOOK_KEYS).nullable().catch(null).parse(fd.get("look")),
      level: z.enum(LEVELS).nullable().catch(null).parse(fd.get("level")),
    });
  });
  if ("error" in r) return r;
  redirect(`/experience/rooms/${r.value}`);
}

const chosenSet = z.object({ key: z.string().refine(isSet, "Choose a set again"), type: z.string().max(20), level: z.enum(LEVELS), look: z.enum(LOOK_KEYS), n: z.record(z.string().max(20), z.number().finite()) });
/** A ready set: into a new room, into one that exists, or into the client's quotation. */
export async function placeSet(_: FormState, fd: FormData): Promise<FormState> {
  const intent = String(fd.get("intent"));
  const r = await run(async (actor) => {
    let raw: unknown = null;
    try { raw = JSON.parse(String(fd.get("set")).slice(0, 2_000)); } catch { throw new ProcurementError("Choose the set again"); }
    const v = chosenSet.parse(raw);
    const set = { ...choice(v.key, v), look: v.look };
    const name = text("a name", 120).parse(String(fd.get("name") ?? "").trim() || setInfo(v.key).label);
    if (intent === "quote") return `/quotes/${await svc.quoteSet(actor, z.string().uuid("Choose the client first").parse(fd.get("leadId")), set, name, formInt("How many", 1, 200).parse(fd.get("copies")) ?? 1)}`;
    if (intent === "add") {
      const roomId = z.string().uuid("Choose the room first").parse(fd.get("roomId"));
      await svc.addSet(actor, roomId, set);
      return `/experience/rooms/${roomId}`;
    }
    return `/experience/rooms/${await svc.createRoom(actor, { name, leadId: maybeId.parse(fd.get("leadId")), scene: "empty", set })}`;
  });
  if ("error" in r) return r;
  redirect(r.value);
}

const chosenSpace = z.object({
  rows: z.array(z.object({ key: z.string().refine(isSet, "Choose a set again"), type: z.string().max(20), n: z.record(z.string().max(20), z.number().finite()), name: z.string().trim().min(1, "Give every set a name").max(80), many: z.number().int().min(1).max(50), walls: z.boolean() })).min(1, "Add a set first").max(24, "Use up to 24 different sets"),
  level: z.enum(LEVELS), look: z.enum(LOOK_KEYS), size: z.object({ w: z.number().int().min(2_400).max(30_000), d: z.number().int().min(2_400).max(30_000) }, "Each side of the space needs to be 2.4 to 30 m").nullable(),
});
/** Several sets as one space: a new room, or the client's quotation. */
export async function placeSpace(_: FormState, fd: FormData): Promise<FormState> {
  const r = await run(async (actor) => {
    let raw: unknown = null;
    try { raw = JSON.parse(String(fd.get("space")).slice(0, 20_000)); } catch { throw new ProcurementError("Choose the sets again"); }
    const v = chosenSpace.parse(raw);
    const space = { ...v, rows: v.rows.map((x) => { const key = x.key as SetKey; const { type, n } = choice(key, x); return { ...x, key, type, n }; }) };
    const name = text("a name", 120).parse(String(fd.get("name") ?? "").trim() || "New space");
    if (fd.get("intent") === "quote") return `/quotes/${await svc.quoteSpace(actor, z.string().uuid("Choose the client first").parse(fd.get("leadId")), space, name)}`;
    return `/experience/rooms/${await svc.createRoom(actor, { name, leadId: maybeId.parse(fd.get("leadId")), scene: "empty", space })}`;
  });
  if ("error" in r) return r;
  redirect(r.value);
}

/** Saved while people work, so it doesn't refresh the page. */
export async function saveRoom(roomId: string, seen: string, input: { name: string; data: RoomData; rates?: MakingRates }) {
  const actor = actorOf(await requireStudio());
  let over = false;
  const r = await caught(() =>
    svc.saveRoom(actor, id.parse(roomId), String(seen), { name: text("a name", 120).parse(input.name), data: roomSchema.parse(input.data), ...(input.rates && { rates: ratesSchema.parse(input.rates) }) }).catch((e: unknown) => { over = e instanceof ProcurementError && /else changed|chosen/.test(e.message); throw e; }),
  );
  // `over`: trying again is no use. The reason itself can be in Arabic.
  return "error" in r ? { error: r.error, over } : { seen: r.value };
}
export async function roomAction(_: FormState, fd: FormData): Promise<FormState> {
  const roomId = id.parse(fd.get("id"));
  const intent = String(fd.get("intent"));
  const r = await run(async (actor): Promise<string | null> => {
    if (intent === "share" || intent === "unshare") await svc.shareRoom(actor, roomId, intent === "share");
    else if (intent === "copy") return `/experience/rooms/${await svc.copyRoom(actor, roomId)}`;
    else if (intent === "quote") return `/quotes/${await svc.quoteRoom(actor, roomId)}`;
    else if (intent === "lead") await svc.setRoomLead(actor, roomId, maybeId.parse(fd.get("leadId")));
    else if (intent === "delete") {
      await svc.deleteRoom(actor, roomId);
      return "/experience";
    }
    return null;
  });
  if ("error" in r) return r;
  if (r.value) redirect(r.value);
  return { ok: "Done" };
}

export async function browseProducts(f: { q?: string; category?: string; page?: number; maxAed?: number; stocked?: boolean }, token?: string) {
  const studioId = token ? (await svc.roomByToken(String(token)))?.studioId : (await requireStudio()).studio.id;
  if (!studioId) return { rows: [], more: false };
  return svc.browseProducts(studioId, { q: String(f.q ?? "").slice(0, 100), category: f.category ? String(f.category).slice(0, 100) : undefined, page: Number(f.page) || 1, maxFils: Math.min(1e11, Math.max(0, Number(f.maxAed) || 0)) * 100 || undefined, stocked: f.stocked === true, placeable: true });
}
/** Pieces that complete the room on screen. */
export async function goesInRoom(productIds: string[], token?: string): Promise<Showcase[]> {
  const studioId = token ? (await svc.roomByToken(String(token)))?.studioId : (await requireStudio()).studio.id;
  if (!studioId) return [];
  const ids = z.array(z.string().uuid()).max(300).catch([]).parse(productIds);
  const found = await svc.suggest(studioId, ids.map((productId) => ({ productId, room: "", quantity: 1 })), false, 14);
  return found.flatMap((f) => f.picks.slice(0, 2).map((p) => ({ id: p.id, name: p.name, category: f.category, description: null, image: p.image, shape: p.shape, w: p.w, d: p.d, h: p.h, priceFils: p.priceFils, unit: p.unit, inStock: false, spec: p.spec, brand: null })));
}
/** Stand-ins and stock for the pieces in the room. */
export async function standIns(productIds: string[]): Promise<Alts> {
  const ctx = await requireStudio();
  if (!can(ctx.role, "view_catalogue")) return {};
  return svc.standIns(ctx.studio.id, z.array(z.string().uuid()).max(300).catch([]).parse(productIds), can(ctx.role, "view_costs"));
}
/** The choices for one small part, read when its picker opens. */
export async function roomParts(kind: string, token?: string): Promise<Part[]> {
  const k = z.enum(PART_KINDS).parse(kind);
  if (token) {
    const room = await svc.roomByToken(String(token));
    return room ? svc.partOptions(room.studioId, k, false) : [];
  }
  const ctx = await requireStudio();
  return can(ctx.role, "view_catalogue") ? svc.partOptions(ctx.studio.id, k, can(ctx.role, "view_costs")) : [];
}
export async function askAvailability(roomId: string, wants: { id: string; quantity: number }[]) {
  return run((actor) => askSuppliers(actor, id.parse(roomId), z.array(z.object({ id, quantity: z.number().finite().min(0).max(1e6) })).max(400).parse(wants)));
}
export async function setRoomBudget(roomId: string, aed: number | null) {
  const actor = actorOf(await requireStudio());
  const r = await caught(() => svc.setRoomBudget(actor, id.parse(roomId), z.number().int().min(1).max(1e9).nullable().parse(aed && Math.round(aed) * 100)));
  return "error" in r ? r : {};
}
export async function openedRoom(token: string) {
  await svc.roomOpened(String(token));
}
export async function chooseRoom(token: string, name: string, data: RoomData): Promise<{ error?: string }> {
  const r = await caught(() => svc.chooseRoom(String(token), { name: text("your name", 120).parse(name), data: roomSchema.parse(data) }));
  if ("error" in r) return r;
  revalidatePath(`/room/${token}`);
  return {};
}

// Materials -----------------------------------------------------------------------

export async function saveMaterial(_: FormState, fd: FormData): Promise<FormState> {
  const materialId = maybeId.parse(fd.get("id"));
  const r = await run((actor) =>
    svc.saveMaterial(actor, materialId, {
      vendor: text("the vendor", 100).parse(fd.get("vendor")), code: text("the code", 60).parse(fd.get("code")), name: text("a name").parse(fd.get("name")),
      kind: z.enum(MATERIAL_KINDS).parse(fd.get("kind")), pattern: z.enum(PATTERNS).parse(fd.get("pattern")), colour: z.string().regex(/^#[0-9a-f]{6}$/i, "Choose a colour").parse(fd.get("colour")),
      sheetL: formInt("Sheet length", 100, 10_000).parse(fd.get("sheetL")), sheetW: formInt("Sheet width", 100, 10_000).parse(fd.get("sheetW")),
      costFils: formAmount("Cost").parse(fd.get("costFils")) ?? 0, upliftPct: formInt("The addition", 0, 500).parse(fd.get("upliftPct")) ?? 0,
      status: z.enum(AVAILABILITY).parse(fd.get("status")), leadDays: formInt("Days to order", 0, 365).parse(fd.get("leadDays")), active: fd.get("intent") !== "retire",
    }),
  );
  return "error" in r ? r : { ok: "Saved" };
}
export async function importMaterials(_: FormState, fd: FormData): Promise<FormState> {
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file" };
  if (file.size > 3_000_000) return { error: "Files can be up to 3 MB. Split the list by vendor." };
  const { items, errors } = readMaterials(await file.text());
  const r = await run((actor) => svc.importMaterials(actor, items));
  if ("error" in r) return r;
  const speaks = await tongue(), { t } = speaks, wrong = errors.slice(0, 5).map((e) => readable(speaks, e)).join(". ");
  const skipped = errors.length ? ` ${t("{n} skipped.", { n: errors.length })} ${wrong}` : "";
  return items.length ? { ok: `${t("{n} materials added or updated.", { n: r.value })}${skipped}` } : { error: wrong || "The file is empty" };
}
export async function addStarterMaterials(): Promise<FormState> {
  const r = await run((actor) => svc.importLibraryMaterials(actor, libraryMaterials()));
  return "error" in r ? r : { ok: (await tongue()).t("{n} materials added", { n: r.value }) };
}
export async function addPhoto(_: FormState, fd: FormData): Promise<FormState> {
  const file = fd.get("file");
  if (!(file instanceof File)) return { error: "Choose a photo" };
  if (isDemo((await requireStudio()).user.email)) return { error: DEMO_LIMIT };
  const r = await run(async (actor) => {
    const productId = maybeId.parse(fd.get("productId"));
    await svc.addPhoto(actor, productId ? { productId } : { materialId: id.parse(fd.get("materialId")) }, Buffer.from(await file.arrayBuffer()));
  });
  return "error" in r ? r : { ok: "Photo added" };
}
export async function removePhoto(_: FormState, fd: FormData): Promise<FormState> {
  const r = await run((actor) => svc.removePhoto(actor, id.parse(fd.get("id"))));
  return "error" in r ? r : { ok: "Photo removed" };
}
