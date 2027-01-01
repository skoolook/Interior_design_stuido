"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { formQty, numberedFields } from "@/lib/form-values";
import { readable } from "@/lib/made";
import { moves } from "@/lib/move-service";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import * as store from "@/lib/stock-service";
import { tongue } from "@/lib/tongue";
import type { FormState } from "./auth";

/** What people do in the store. The service checks who may do it. */
const uuid = z.string().uuid("Something went wrong. Reload the page and try again.");
async function save(work: (a: Actor) => Promise<[string, Record<string, number>?]>): Promise<FormState> {
  const actor = actorOf(await requirePermission("view_procurement")), speaks = await tongue();
  try {
    const [say, blanks] = await work(actor);
    await store.runStore(actor.studioId).catch((e) => console.error("Looking after the store failed:", e instanceof Error ? e.message : e));
    revalidatePath("/procurement", "layout");
    return { ok: speaks.t(say, blanks) };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: readable(speaks, e.message) };
    if (e instanceof z.ZodError) return { error: readable(speaks, e.issues[0].message) };
    throw e;
  }
}
export const takeForJob = async (_: FormState, fd: FormData) => save(async (a) => { await store.takeForJob(a, uuid.parse(fd.get("id")), formQty("Quantity").parse(fd.get("quantity"))); return ["Kept for the job. It won't be bought."]; });
export const sendHeld = async (_: FormState, fd: FormData) => save(async (a) => { const part = Object.fromEntries(Object.entries(numberedFields(fd, "send")).filter(([, v]) => v.trim()).map(([id, v]) => [uuid.parse(id), formQty("Quantity").parse(v)])); if (Object.keys(part).length && !Object.values(part).some((n) => n > 0)) throw new ProcurementError("Write how much of it went"); const all = await store.sendHeld(a, uuid.parse(fd.get("id")), part); await moves(a.studioId).catch((e) => console.error("Planning deliveries failed:", e instanceof Error ? e.message : e)); return [all ? "Written down. It is on site now." : "Written down. The rest waits in the store."]; });
export const putBack = async (_: FormState, fd: FormData) => save(async (a) => { await store.putBack(a, uuid.parse(fd.get("id"))); return ["Back on the shelf"]; });
export const saveCount = async (_: FormState, fd: FormData) =>
  save(async (a) => {
    const rows = Object.entries(numberedFields(fd, "count")).filter(([, v]) => v.trim()).map(([id, v]) => ({ id: uuid.parse(id), quantity: v.trim() === "0" ? 0 : formQty("Quantity").parse(v) }));
    const r = await store.saveCount(a, rows);
    return r.off ? ["{n} counted, {m} were different and are put right", { n: r.counted, m: r.off }] : ["{n} counted, all as written down", { n: r.counted }];
  });
export const tidy = async () => save(async (a) => { const n = await store.tidy(a); return n ? ["{n} put in order", { n }] : ["Nothing more can be done by itself. Open the ones below."]; });
export const joinTwins = async (_: FormState, fd: FormData) => save(async (a) => { await store.joinTwins(a, uuid.parse(fd.get("keep")), uuid.parse(fd.get("id"))); return ["Joined"]; });
export const askedFor = async (_: FormState, fd: FormData) => save(async (a) => { await store.askedFor(a, fd.getAll("id").map((v) => uuid.parse(v))); return ["Marked as asked"]; });
