"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { cleanFileName } from "@/lib/files";
import { western } from "@/lib/digits";
import { formDay, formText } from "@/lib/form-values";
import { GATE_KINDS, type GateKind } from "@/lib/gate";
import { TRUCK_KEYS, readItems, type TruckKey } from "@/lib/logistics";
import * as mv from "@/lib/move-service";
import * as ps from "@/lib/pass-service";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import { actorOf } from "@/lib/procurement-data";
import type { FormState } from "./auth";

const uuid = z.string().uuid("Something went wrong. Reload the page and try again.");
const idOf = (fd: FormData, k = "id") => uuid.parse(fd.get(k));
const must = (m: string) => formText.refine((v): v is string => !!v, m);
const dayMust = (label: string) => formDay(label).refine((v): v is string => !!v, `Choose the ${label}`);

async function save(ok: string | ((v: unknown) => string), work: (a: Actor) => Promise<unknown>): Promise<FormState> {
  const actor = actorOf(await requirePermission("view_procurement")), speaks = await tongue();
  try {
    const v = await work(actor);
    revalidatePath("/logistics", "layout");
    return { ok: readable(speaks, typeof ok === "string" ? ok : ok(v)) };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: readable(speaks, e.message) };
    if (e instanceof z.ZodError) return { error: readable(speaks, e.issues[0].message) };
    throw e;
  }
}
const inDigits = (fd: FormData, k: string) => formText.parse(western(String(fd.get(k) ?? "")));
const readWho = (fd: FormData) => ({
  driverName: formText.parse(fd.get("driverName")), driverPhone: inDigits(fd, "driverPhone"), plate: inDigits(fd, "plate"),
  driverIdNo: formText.refine((v) => !v || /^784-?\d{4}-?\d{7}-?\d$/.test(v.replace(/\s/g, "")), "An Emirates ID number has 15 digits and starts with 784").parse(western(String(fd.get("driverIdNo") ?? ""))),
});
export const saveMoveRules = async (_: FormState, fd: FormData) => save("Saved. Trips were planned again.", (a) => mv.saveMoveRules(a, { yard: formText.parse(fd.get("yard")), factory: formText.parse(fd.get("factory")), autoPass: fd.get("autoPass") === "yes" }));
export const saveTruck = async (_: FormState, fd: FormData) => {
  const id = String(fd.get("id") ?? "") || null;
  if (fd.get("intent") === "delete") return save("Removed", (a) => mv.removeTruck(a, uuid.parse(id)));
  return save("Saved. Trips were planned again.", (a) => mv.saveTruck(a, id && uuid.parse(id), { ...readWho(fd), kind: z.enum(TRUCK_KEYS as [TruckKey, ...TruckKey[]]).parse(fd.get("kind")), plate: must("Enter the number plate").parse(inDigits(fd, "plate") ?? "") }));
};
export const settleTrip = async (_: FormState, fd: FormData) =>
  fd.get("intent") === "auto" ? save("Planned again", (a) => mv.letPlannerDecide(a, idOf(fd))) : save("Saved. This trip stays as you set it.", (a) => mv.settleTrip(a, idOf(fd), { ...readWho(fd), day: dayMust("day").parse(fd.get("day")), truckId: String(fd.get("truckId") ?? "") ? idOf(fd, "truckId") : null }));
export const arrangePickup = async (_: FormState, fd: FormData) => save("Arranged. The message to them is on the supplier desk.", (a) => mv.arrangePickup(a, idOf(fd), dayMust("day").parse(fd.get("day")), String(fd.get("time") ?? "")).then(() => undefined));
export const addHaul = async (_: FormState, fd: FormData) =>
  save("Added, and put on a trip where it fits", (a) => mv.addHaul(a, { leadId: idOf(fd, "leadId"), title: must("Say what this is").parse(fd.get("title")).slice(0, 200), from: formText.parse(fd.get("from")), to: formText.parse(fd.get("to")), way: z.enum(["to", "from", "none"]).parse(fd.get("way")), items: readItems(formText.parse(fd.get("items")) ?? ""), readyOn: dayMust("day it is ready").parse(fd.get("readyOn")), byOn: formDay("latest day").parse(fd.get("byOn")) }));
export const removeHaul = async (_: FormState, fd: FormData) => save("Removed", (a) => mv.removeHaul(a, idOf(fd)));

export async function addPass(_: FormState, fd: FormData): Promise<FormState> {
  let id = "";
  const r = await save("", async (a) => {
    id = await ps.addPass(a, { ...readWho(fd), leadId: idOf(fd, "leadId"), direction: z.enum(["in", "out"]).parse(fd.get("direction")), reason: must("Say what it is for").parse(fd.get("reason")).slice(0, 200), day: dayMust("day").parse(fd.get("day")), backOn: formDay("day it leaves again").parse(fd.get("backOn")), items: readItems(formText.parse(fd.get("items")) ?? "") });
  });
  if (r?.error) return r;
  redirect(`/logistics/passes/${id}`);
}
export const saveWho = async (_: FormState, fd: FormData) => save("Saved", (a) => ps.saveWho(a, idOf(fd), { ...readWho(fd), day: formDay("day").parse(fd.get("day")) }));
export const passStep = async (_: FormState, fd: FormData) => {
  const what = z.enum(["mail", "sent", "approved", "cancelled", "again"]).parse(fd.get("intent"));
  if (what === "mail") return save("Sent, with everything attached", (a) => ps.sendPass(a, idOf(fd)));
  return save({ sent: "Marked as asked for", approved: "Approved. The driver sees the number.", cancelled: "Cancelled", again: "Open again" }[what], (a) => ps.markPass(a, idOf(fd), what, inDigits(fd, "ref")));
};
export const saveGate = async (_: FormState, fd: FormData) =>
  save("Saved. Passes were filled in again.", (a) => ps.saveGate(a, idOf(fd, "leadId"), {
    on: fd.get("kind") !== "none", kind: fd.get("kind") === "none" ? "building" : z.enum(GATE_KINDS as [GateKind, ...GateKind[]]).parse(fd.get("kind")), host: formText.parse(fd.get("host")), unit: formText.parse(fd.get("unit")), hours: formText.parse(fd.get("hours")),
    hostEmail: z.union([z.literal(""), z.string().trim().toLowerCase().email("Enter a valid email")]).transform((v) => v || null).parse(fd.get("hostEmail") ?? ""),
  }));
export async function savePaper(_: FormState, fd: FormData): Promise<FormState> {
  if (fd.get("intent") === "delete") return save("Removed", (a) => ps.removePaper(a, idOf(fd)));
  const file = fd.get("file");
  const kind = z.enum(["company", "person", "vehicle", "form"]).parse(fd.get("kind"));
  return save((v) => (kind !== "form" ? "Saved" : v ? `Saved. It has ${v} boxes, and Fitwise fills the ones it is sure of.` : "Saved. This form has no boxes that can be filled on a screen, so the details go on your letter instead."), async (a) => {
    if (!(file instanceof File) || !file.size) throw new ProcurementError("Choose a file");
    if (file.size > 5 * 1024 * 1024) throw new ProcurementError("Files can be up to 5 MB");
    const name = formText.parse(fd.get("name")) ?? (kind === "form" ? cleanFileName(file.name) : null);
    if (!name) throw new ProcurementError(kind === "person" ? "Enter the driver's name" : kind === "vehicle" ? "Enter the number plate" : "Say what this paper is");
    return ps.addPaper(a, { kind, name, leadId: String(fd.get("leadId") ?? "") ? idOf(fd, "leadId") : null, expiresOn: formDay("last day").parse(fd.get("expiresOn")), data: Buffer.from(await file.arrayBuffer()) });
  });
}

// Without signing in ------------------------------------------------------------------------------------

async function open(ok: string, path: string, work: () => Promise<void>): Promise<FormState> {
  try {
    await work();
    revalidatePath(path);
    revalidatePath("/logistics", "layout");
    return { ok };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: e.message };
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    throw e;
  }
}
const token = (fd: FormData) => z.string().min(20).max(100).parse(fd.get("token"));
export const driverDid = async (_: FormState, fd: FormData) => open("Done", `/trip/${token(fd)}`, () => mv.driverDid(token(fd), z.string().max(1000).parse(fd.get("stop"))));
export const supplierSaysWho = async (_: FormState, fd: FormData) =>
  open("Thank you. The gate pass is being arranged.", `/po/${token(fd)}`, () => ps.supplierSaysWho(token(fd), { ...readWho(fd), driverName: must("Enter the driver's name").parse(fd.get("driverName")), driverPhone: must("Enter the driver's mobile").parse(fd.get("driverPhone")), plate: must("Enter the number plate").parse(inDigits(fd, "plate") ?? "") }));
