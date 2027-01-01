import "server-only";
import { and, asc, desc, eq, isNull, ne, or } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { gatePapers, gatePasses, gateRules, leads, procurementProjects, purchaseOrders, studios, users } from "@/db/schema";
import { cleanFileName, sniffType, MAX_FILE_BYTES } from "./files";
import { GATES, missingOf, papersFor, type FormFacts, type GateKind, type PassItem } from "./gate";
import { countBoxes, fillForm, joinPdf, letterPdf } from "./gate-papers";
import { draftOf, mailReady, sendMail, type MailFile } from "./mail";
import { moves } from "./move-service";
import { addDays, dayText, today } from "./procurement";
import { fail, need, newToken, nextNumber, record, type Actor } from "./procurement-service";
import { roomFor } from "./storage";

/** Everything a gate wants to see for one pass: the letter, its own form filled in, and the copies. Personal papers are only for people who run orders. */
export async function passOf(actor: Actor, id: string) {
  need(actor, "manage_procurement");
  const [row] = await db.select({ p: gatePasses, g: gateRules, lead: leads, site: procurementProjects, studio: studios }).from(gatePasses).innerJoin(gateRules, eq(gateRules.leadId, gatePasses.leadId)).innerJoin(leads, eq(leads.id, gatePasses.leadId)).innerJoin(studios, eq(studios.id, gatePasses.studioId)).leftJoin(procurementProjects, eq(procurementProjects.leadId, gatePasses.leadId)).where(and(eq(gatePasses.id, id), eq(gatePasses.studioId, actor.studioId)));
  if (!row) return null;
  const all = await db.select({ id: gatePapers.id, kind: gatePapers.kind, name: gatePapers.name, expiresOn: gatePapers.expiresOn, contentType: gatePapers.contentType, leadId: gatePapers.leadId, boxes: gatePapers.boxes }).from(gatePapers).where(and(eq(gatePapers.studioId, actor.studioId), or(isNull(gatePapers.leadId), eq(gatePapers.leadId, row.p.leadId)))).orderBy(asc(gatePapers.createdAt));
  const papers = all.filter((x): x is typeof x & { kind: "company" | "person" | "vehicle" } => x.kind !== "form");
  return { ...row, form: all.findLast((x) => x.kind === "form") ?? null, papers: papersFor(row.p, papers), missing: missingOf(row.p, row.g, papers, today()) };
}
type PassFile = NonNullable<Awaited<ReturnType<typeof passOf>>>;

async function contactOf(actor: Actor) {
  const [u] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, actor.userId));
  return u;
}
async function build(actor: Actor, id: string) {
  const x = (await passOf(actor, id)) ?? fail("Pass not found");
  const me = await contactOf(actor);
  const { p, g, site, studio, lead } = x;
  const data = new Map((x.papers.length || x.form ? await db.select({ id: gatePapers.id, data: gatePapers.data }).from(gatePapers).where(inArray(gatePapers.id, [...x.papers.map((y) => y.id), ...(x.form ? [x.form.id] : [])])) : []).map((r) => [r.id, new Uint8Array(r.data)]));
  const facts: FormFacts = {
    day: p.day, items: p.items, driverName: p.driverName, driverPhone: p.driverPhone, driverIdNo: p.driverIdNo, plate: p.plate, truck: p.truck, number: p.number, company: studio.name, host: g.host, unit: g.unit, direction: p.direction, reason: p.reason,
    contact: site?.siteContact ?? me.name, contactPhone: site?.siteContactPhone ?? null, todayText: dayText(today()), dayText: dayText(p.day),
  };
  const ending = (t: string) => ({ "application/pdf": "pdf", "image/png": "png", "image/webp": "webp" })[t] ?? "jpg";
  const copies: MailFile[] = x.papers.map((y) => ({ name: `${y.kind === "company" ? "" : y.kind === "person" ? "ID " : "Vehicle "}${y.name}.${ending(y.contentType)}`, type: y.contentType, data: data.get(y.id)! }));
  const form = x.form && x.form.boxes ? await fillForm(data.get(x.form.id)!, facts).catch(() => null) : null;
  const letter = await letterPdf({ ...facts, kindLabel: GATES[g.kind].label, address: studio.address, trn: studio.trn, deliveryTo: site?.siteAddress ?? [lead.building, lead.community].filter(Boolean).join(", "), backOn: p.backOn && dayText(p.backOn), attached: [form && "your form", ...x.papers.map((y) => y.name)].filter((s): s is string => !!s), stamp: GATES[g.kind].ids, color: studio.brandColor });
  const files: MailFile[] = [{ name: `Gate pass request ${p.number}.pdf`, type: "application/pdf", data: letter }, ...(form ? [{ name: `Form ${p.number}.pdf`, type: "application/pdf", data: form.data }] : []), ...copies];
  const text = [
    `Hello${g.host ? ` ${g.host} team` : ""},`, "",
    `Please issue a gate pass for goods going ${p.direction} on ${dayText(p.day)}${g.unit ? `, ${g.unit}` : ""}.`, "",
    `Driver: ${[p.driverName, p.driverPhone].filter(Boolean).join(", ") || "to follow"}`, `Vehicle: ${[p.plate, p.truck].filter(Boolean).join(", ") || "to follow"}`, `Reason: ${p.reason}`,
    ...(p.backOn ? [`Leaving again by: ${dayText(p.backOn)}`] : []), "", "Goods:", ...p.items.slice(0, 40).map((i) => `- ${i.quantity.toLocaleString("en-US")} ${i.unit} ${i.name}`), ...(p.items.length > 40 ? ["- the rest is in the attached list"] : []), "",
    `The request${form ? ", your form" : ""} and our papers are attached. Our reference is ${p.number}. Please reply with the pass number.`, "", "Thank you,", me.name, studio.name,
  ].join("\n");
  return { ...x, me, files, form, text, subject: `Gate pass ${p.direction}, ${dayText(p.day)}: ${studio.name}, ${p.number}` };
}
export type { PassFile };

export async function passPack(actor: Actor, id: string) {
  const b = await build(actor, id);
  const { data, left } = await joinPdf(b.files);
  return { name: `Gate pass ${b.p.number}.pdf`, data, left };
}
export async function passDraft(actor: Actor, id: string) {
  const b = await build(actor, id);
  return { name: `Gate pass ${b.p.number}.eml`, data: draftOf({ to: b.g.hostEmail ?? "", replyTo: null, subject: b.subject, text: b.text, files: b.files }) };
}
/** For the screen: what the form got and what stays for a person. */
export async function passPreview(actor: Actor, id: string) {
  const b = await build(actor, id);
  return { text: b.text, subject: b.subject, files: b.files.map((f) => ({ name: f.name, size: f.data.length })), form: b.form && { filled: b.form.filled, boxes: b.form.boxes, empty: b.form.empty.slice(0, 12) } };
}

const lock = async (actor: Actor, id: string) => { need(actor, "manage_procurement"); const [p] = await db.select().from(gatePasses).where(and(eq(gatePasses.id, id), eq(gatePasses.studioId, actor.studioId))); return p ?? fail("Pass not found"); };

/** Emails it from the app. Never twice for the same facts. */
export async function sendPass(actor: Actor, id: string) {
  const b = await build(actor, id);
  if (b.p.status !== "draft") fail("This pass was already asked for");
  if (b.missing.length) fail(`Still missing: ${b.missing.join(", ")}`);
  if (!mailReady()) fail("No mail account is connected. Open the ready email and send it yourself.");
  const [mine] = await db.update(gatePasses).set({ status: "sent", sentAt: new Date(), sentTo: b.g.hostEmail, note: null }).where(and(eq(gatePasses.id, id), eq(gatePasses.status, "draft"))).returning({ at: gatePasses.sentAt });
  if (!mine) return;
  const r = await sendMail({ to: b.g.hostEmail!, replyTo: b.me.email, from: b.studio.name, subject: b.subject, text: b.text, files: b.files }, `${id}:${b.p.day}:${mine.at!.getTime()}`);
  if (!r.ok) { await db.update(gatePasses).set({ status: "draft", sentAt: null, sentTo: null, note: b.p.note }).where(eq(gatePasses.id, id)); fail(r.why); }
  await db.transaction((tx) => record(tx, actor, { leadId: b.p.leadId }, `Asked ${b.g.host ?? "the gate"} for pass ${b.p.number}, ${b.p.direction} on ${dayText(b.p.day)}`));
  await moves(actor.studioId);
}
export async function markPass(actor: Actor, id: string, what: "sent" | "approved" | "cancelled" | "again", ref: string | null) {
  const p = await lock(actor, id);
  if (p.status === "used") fail("This pass was already used");
  const set = {
    sent: { status: "sent" as const, sentAt: new Date(), sentTo: null, note: null }, approved: { status: "approved" as const, ref, note: null, sentAt: p.sentAt ?? new Date() },
    cancelled: { status: "cancelled" as const, note: null }, again: { status: "draft" as const, ref: null, sentAt: null, note: null },
  }[what];
  // The driver may have passed the gate while the page was open.
  const [still] = await db.update(gatePasses).set(set).where(and(eq(gatePasses.id, id), ne(gatePasses.status, "used"))).returning({ id: gatePasses.id });
  if (!still) fail("This pass was already used");
  await db.transaction((tx) => record(tx, actor, { leadId: p.leadId }, { sent: `Asked for gate pass ${p.number}`, approved: `Gate pass ${p.number} was approved${ref ? `, number ${ref}` : ""}`, cancelled: `Cancelled gate pass ${p.number}`, again: `Opened gate pass ${p.number} again` }[what]));
  await moves(actor.studioId);
}
type Who = { driverName: string | null; driverPhone: string | null; driverIdNo: string | null; plate: string | null };
const changed = (p: Who, w: Who) => p.driverName !== w.driverName || p.plate !== w.plate || p.driverIdNo !== w.driverIdNo;
export async function saveWho(actor: Actor, id: string, w: Who & { day: string | null }) {
  const p = await lock(actor, id);
  if (p.status === "used" || p.status === "cancelled") fail("This pass is closed");
  if (p.tripId) fail("The driver and the truck come from the trip. Change them there.");
  // Other days follow the order or the return, so only passes made by hand can move here.
  const own = !p.key.startsWith("in:") && !p.key.startsWith("out:p") && !p.key.startsWith("out:b");
  const { day, ...who } = w;
  const move = own && day && day !== p.day;
  if (move && day < today()) fail("That day is over");
  const again = p.status !== "draft" && (changed(p, who) || move);
  await db.update(gatePasses).set({ ...who, ...(move ? { day } : {}), ...(again ? { status: "draft", ref: null, note: `${move ? "The day" : "The driver or truck"} changed. Ask the gate again.` } : {}) }).where(eq(gatePasses.id, id));
  await moves(actor.studioId);
}
export async function addPass(actor: Actor, input: { leadId: string; direction: "in" | "out"; reason: string; day: string; backOn: string | null; items: PassItem[] } & Who) {
  need(actor, "manage_procurement");
  if (!input.items.length) fail("List what goes through the gate, one thing on each line");
  if (input.day < today()) fail("That day is over");
  if (input.backOn && (input.direction === "out" || input.backOn < input.day)) fail("Things can only come back out after they went in");
  const [g] = await db.select().from(gateRules).where(and(eq(gateRules.leadId, input.leadId), eq(gateRules.studioId, actor.studioId)));
  if (!g?.on) fail("Say first what kind of gate this job is behind");
  const id = await db.transaction(async (tx) => (await tx.insert(gatePasses).values({ ...input, studioId: actor.studioId, key: `own:${newToken()}`, number: await nextNumber(tx, actor.studioId, "gp") }).returning({ id: gatePasses.id }))[0].id);
  await moves(actor.studioId);
  return id;
}

// The gate and the papers ------------------------------------------------------------------------------

export async function saveGate(actor: Actor, leadId: string, input: { on: boolean; kind: GateKind; host: string | null; hostEmail: string | null; unit: string | null; hours: string | null }) {
  need(actor, "manage_procurement");
  const [l] = await db.select({ id: leads.id }).from(leads).where(and(eq(leads.id, leadId), eq(leads.studioId, actor.studioId), eq(leads.stage, "won")));
  if (!l) fail("Job not found");
  await db.insert(gateRules).values({ ...input, leadId, studioId: actor.studioId }).onConflictDoUpdate({ target: gateRules.leadId, set: input });
  await moves(actor.studioId);
}
export async function addPaper(actor: Actor, input: { kind: "company" | "person" | "vehicle" | "form"; name: string; leadId: string | null; expiresOn: string | null; data: Buffer }) {
  need(actor, "manage_procurement");
  if (!input.data.length) fail("Choose a file");
  if (input.data.length > MAX_FILE_BYTES) fail("Files can be up to 5 MB");
  const type = sniffType(input.data);
  if (!type || type === "image/webp") fail("Upload a PDF, a JPG or a PNG");
  let boxes = 0;
  if (input.kind === "form") {
    if (type !== "application/pdf") fail("The gate's form has to be a PDF");
    if (!input.leadId) fail("Choose the job this form is for");
    boxes = (await countBoxes(input.data)) ?? fail("This PDF can't be opened. It may have a password. Ask for one without.");
  }
  if (input.leadId) { const [l] = await db.select({ id: leads.id }).from(leads).where(and(eq(leads.id, input.leadId), eq(leads.studioId, actor.studioId))); if (!l) fail("Job not found"); }
  await db.transaction(async (tx) => {
    await roomFor(tx, actor.studioId, input.data.length);
    // A newer copy takes the place of the old one.
    await tx.delete(gatePapers).where(and(eq(gatePapers.studioId, actor.studioId), eq(gatePapers.kind, input.kind), input.kind === "form" ? eq(gatePapers.leadId, input.leadId!) : eq(gatePapers.name, input.name)));
    await tx.insert(gatePapers).values({ studioId: actor.studioId, kind: input.kind, leadId: input.kind === "form" ? input.leadId : null, name: cleanFileName(input.name), expiresOn: input.expiresOn, contentType: type, size: input.data.length, data: input.data, boxes });
  });
  await moves(actor.studioId);
  return boxes;
}
export async function removePaper(actor: Actor, id: string) {
  need(actor, "manage_procurement");
  await db.delete(gatePapers).where(and(eq(gatePapers.id, id), eq(gatePapers.studioId, actor.studioId)));
  await moves(actor.studioId);
}
export async function paperData(actor: Actor, id: string) {
  need(actor, "manage_procurement");
  return (await db.select().from(gatePapers).where(and(eq(gatePapers.id, id), eq(gatePapers.studioId, actor.studioId))))[0] ?? null;
}
export async function papersPage(actor: Actor) {
  need(actor, "manage_procurement");
  const [papers, gates] = await Promise.all([
    db.select({ id: gatePapers.id, kind: gatePapers.kind, name: gatePapers.name, expiresOn: gatePapers.expiresOn, size: gatePapers.size, boxes: gatePapers.boxes, leadId: gatePapers.leadId }).from(gatePapers).where(eq(gatePapers.studioId, actor.studioId)).orderBy(asc(gatePapers.kind), asc(gatePapers.name)),
    db.select({ id: leads.id, title: leads.title, g: gateRules }).from(leads).leftJoin(gateRules, eq(gateRules.leadId, leads.id)).where(and(eq(leads.studioId, actor.studioId), eq(leads.stage, "won"), isNull(leads.handedOverAt))).orderBy(desc(gateRules.on), asc(leads.title)),
  ]);
  return { papers, gates };
}

// The supplier ------------------------------------------------------------------------------------------

/** On the supplier's own order page: who is coming. They type it once, so nobody here has to ask and retype. */
export async function passForOrder(poId: string) {
  const [p] = await db.select().from(gatePasses).where(and(eq(gatePasses.poId, poId), isNull(gatePasses.tripId), ne(gatePasses.status, "used"), ne(gatePasses.status, "cancelled"))).orderBy(asc(gatePasses.day)).limit(1);
  if (!p || p.day < today()) return null;
  const [g] = await db.select().from(gateRules).where(eq(gateRules.leadId, p.leadId));
  return g?.on ? { id: p.id, status: p.status, day: p.day, ref: p.ref, driverName: p.driverName, driverPhone: p.driverPhone, plate: p.plate, hasId: !!p.driverIdNo, needsId: GATES[g.kind].ids, hours: g.hours, askBy: addDays(p.day, -GATES[g.kind].days) } : null;
}
export async function supplierSaysWho(token: string, w: Who) {
  const [po] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.token, token));
  if (!po?.sentAt) fail("This link is not valid");
  const pass = (await passForOrder(po.id)) ?? fail("No gate pass is needed any more");
  const [p] = await db.select().from(gatePasses).where(eq(gatePasses.id, pass.id));
  const who = { ...w, driverIdNo: w.driverIdNo ?? (w.driverName === p.driverName ? p.driverIdNo : null) };
  await db.update(gatePasses).set({ ...who, ...(p.status !== "draft" && changed(p, who) ? { status: "draft", ref: null, note: "The supplier changed the driver or truck. Ask the gate again." } : {}) }).where(eq(gatePasses.id, p.id));
  await moves(po.studioId);
}
