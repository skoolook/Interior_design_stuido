import "server-only";
import { and, eq, gte, isNotNull, isNull, lt, like, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { autoRuns, deptRules, designSets, habitsOff, leads, notes, quotationLines, tasks } from "@/db/schema";
import type { StudioContext } from "./auth";
import { DOES } from "./automations";
import { analyseAll, askSuppliers } from "./bargain-service";
import { listOf } from "./buy-plan";
import { invoicePayment } from "./client-money";
import { dayOf } from "./day";
import { setAuto } from "./department-service";
import { DEPTS, deptOf, isDept, type DeptKey } from "./depts";
import { visibleLeads } from "./lead-data";
import { giveLead } from "./lead-service";
import { SELLING_ROLES, canAssign } from "./leads";
import { mailReady } from "./mail";
import { moveRulesOf, passesOf } from "./move-service";
import { sendPass } from "./pass-service";
import { makeOptions } from "./options-service";
import { canDraft, draftQuote } from "./estimate-service";
import { noticesDue, sendNotice } from "./terms-service";
import { sendNote } from "./note-service";
import { addDays, awardFlags, dayText, money, moneyShort, plural, qtyText, today } from "./procurement";
import { fromStore, takeForJob } from "./stock-service";
import { rulesOf } from "./automation-service";
import { actorOf, listRfqs, listSuppliers, priceBook, readyToOrder, toRequest } from "./procurement-data";
import { speaksForOwner } from "./authority";
import { awardRfq, createDirectPo, createRfq, decideInvoice, decidePo, fail, submitPo, type Actor } from "./procurement-service";
import { decideExpense, toDecide } from "./expense-service";
import { billingGaps } from "./billing-service";
import { creditInvoice, creditsDue } from "./credit-service";
import { jobsWithSafety, startSafety } from "./safety-service";
import { spanText } from "./time-off";
import { decideOff, listOff } from "./time-off-service";
import { can } from "./roles";
import { workload } from "./studio-data";
import { notify, reviewQuote, startPlan } from "./studio-service";

/**
 * Work that is ready and only waits for a yes. Each idea names everything it would do.
 * Its key holds the facts it was shown with, so a yes to one amount is never a yes to another.
 */
export type Idea = { key: string; say: string; why: string; yes: string; href: string; /** Money and approvals can't be waved away, only looked at. */ must: boolean; /** The line on today's list that this answers. */ covers?: string; /** The department where Fitwise may do this without asking, once that is switched on. */ auto?: DeptKey; run: (actor: Actor) => Promise<unknown> };

const short = (name: string) => name.replace(/ \(sample\)$/, "").split(" ")[0];

export async function ideasOf(ctx: StudioContext, given?: Awaited<ReturnType<typeof dayOf>>): Promise<Idea[]> {
  const { role } = ctx;
  if (role === "partner") return [];
  const me = ctx.user.id;
  const day = given ?? (await dayOf(ctx));
  const D = today();
  const out: Idea[] = [];
  const [people, off] = await Promise.all([
    workload(ctx.studio.id, new Date(`${D}T00:00:00+04:00`)),
    db.select({ key: habitsOff.key }).from(habitsOff).where(and(eq(habitsOff.studioId, ctx.studio.id), eq(habitsOff.userId, me), like(habitsOff.key, "idea:%"))),
  ]);
  const person = (roles: readonly string[]) => roles.flatMap((r) => people.filter((p) => p.role === r))[0];

  if (can(role, "approve_spend")) {
    const boss = speaksForOwner(day.settings, { id: me, role });
    for (const o of day.orders.filter((x) => x.status === "pending_approval" && (boss || !x.ownerSays || !x.checkedById)))
      out.push({ key: `idea:po:${o.id}:${o.netFils}`, say: `Order from ${o.supplier} for ${moneyShort(o.netFils)}`, why: `${o.number} for ${o.job}, before VAT. ${!o.ownerSays ? "It needs a manager's approval." : boss ? "It is large enough to need your yes." : "It needs a manager's approval, and then the owner's."}`, yes: "Approve", href: `/procurement/orders/${o.id}`, must: true, covers: `approve-${o.id}`, run: (a) => decidePo(a, o.id, true, null) });
    for (const b of day.bills.filter((x) => x.status === "pending" && !x.findings.some((f) => f.level === "high" || f.level === "medium")))
      out.push({ key: `idea:bill:${b.id}:${b.netFils + b.vatFils}`, say: `Accept ${b.supplier}'s bill of ${moneyShort(b.netFils + b.vatFils)}`, why: `${b.invoiceNo} matches the order and what arrived.`, yes: "Accept", href: `/procurement/orders/${b.poId}#invoices`, must: true, covers: `bill-${b.id}`, run: (a) => decideInvoice(a, b.id, true, null) });
    const review = day.quotes.filter((q) => q.status === "review" && (boss || !q.ownerSays));
    const lines = review.length ? await db.select({ id: quotationLines.quotationId, cost: quotationLines.costFils }).from(quotationLines).where(inArray(quotationLines.quotationId, review.map((q) => q.id))) : [];
    for (const q of review) {
      const pct = q.totals.netFils ? Math.round((q.totals.profitFils / q.totals.netFils) * 1000) / 10 : 0;
      const open = lines.filter((l) => l.id === q.id && !l.cost).length;
      out.push({ key: `idea:quote:${q.id}:${q.totals.netFils}:${q.totals.profitFils}`, say: `Offer ${q.client} ${moneyShort(q.totals.netFils)}`, why: `${q.number} leaves you ${pct}%, or ${moneyShort(q.totals.profitFils)}. ${q.ownerSays ? "It is large enough to need your yes." : "That is below your minimum."}${open ? ` ${plural(open, "line has", "lines have")} no cost yet.` : ""}`, yes: "Approve", href: `/quotes/${q.id}`, must: true, covers: `quote-${q.id}`, run: (a) => reviewQuote(a, q.id, true, null) });
    }
  }
  if (can(role, "manage_team"))
    for (const o of (await listOff(ctx)).filter((x) => x.status === "asked" && x.userId !== me))
      out.push({ key: `idea:off:${o.id}`, say: `Give ${short(o.name)} ${spanText(o)} off`, why: `${o.cover ? `${short(o.cover)} stands in and gets the work due in those days.` : "Nobody stands in yet. Open it to choose someone."}${o.also.length ? ` ${o.also.map(short).join(" and ")} is away then too, with the same job.` : ""}`, yes: "Approve", href: `/team/off?at=${o.id}#${o.id}`, must: true, run: (a) => decideOff(a, o.id, true) });
  if (can(role, "approve_spend"))
    for (const e of await toDecide(ctx))
      out.push({ key: `idea:spent:${e.id}:${e.grossFils}`, say: `Approve ${moneyShort(e.grossFils)} that ${short(e.by ?? "someone")} spent`, why: `${e.what}, ${e.job ?? "for the office"}, ${dayText(e.spentOn)}. ${e.warn ?? (e.hasReceipt ? "The receipt is there." : "There is no receipt yet.")}`, yes: "Approve", href: `/spending?at=${e.id}#${e.id}`, must: true, run: (a) => decideExpense(a, e.id, true, null) });
  if (can(role, "manage_money"))
    for (const c of await creditsDue(ctx.studio.id))
      out.push({ key: `idea:credit:${c.payment.id}:${c.netFils}:${c.payment.creditNetFils}`, say: `Credit ${c.client} ${moneyShort(c.netFils)} before VAT`, why: `The contract of ${c.title} is now less than what you invoiced. The credit note is for ${c.payment.invoiceNo}${c.payment.paidOn ? ", which is paid, so this money goes back to them" : ", which isn't paid yet"}. It can't be changed afterwards.`, yes: "Make the credit note", href: `/projects/${c.payment.leadId}#payments`, must: true, run: (a) => creditInvoice(a, c.payment.id, { netFils: c.netFils, reason: "Adjusted to the agreed contract" }) });
  const toBill = can(role, "manage_money") ? (await billingGaps(ctx.studio.id)).gaps : [];
  if (can(role, "manage_money"))
    for (const p of (day.collect?.rows ?? []).filter((x) => !x.invoiceNo && (!x.hold || x.handedOver) && x.dueOn <= addDays(D, 5)))
      out.push({ key: `idea:invoice:${p.id}:${p.grossFils}`, say: `Invoice ${p.client} for ${moneyShort(p.grossFils)}`, why: `${p.name}, ${p.dueOn < D ? "was due" : "due"} ${dayText(p.dueOn)}. The amount can't be changed afterwards.${toBill.some((g) => g.leadId === p.leadId) ? ` Their billing details miss ${toBill.find((g) => g.leadId === p.leadId)!.missing}, so add that first.` : ""}`, yes: "Make the invoice", href: `/projects/${p.leadId}#payments`, must: true, covers: `invoice-${p.id}`, run: (a) => invoicePayment(a, p.id) });
  if (canAssign(role)) {
    const sales = people.filter((p) => p.role === "salesperson").sort((a, b) => a.leads - b.leads);
    if (sales.length) for (const l of day.open.filter((x) => !x.ownerId))
      out.push({ key: `idea:give:${l.id}:${sales[0].id}`, say: `Give ${l.clientName} to ${short(sales[0].name)}`, why: `Nobody looks after this lead. ${short(sales[0].name)} has the fewest open leads, ${sales[0].leads}.`, yes: "Yes", href: `/leads/${l.id}`, must: false, covers: `assign-${l.id}`, auto: "sales", run: (a) => giveLead(a, l.id, sales[0].id) });
  }
  if (can(role, "manage_procurement"))
    for (const j of day.jobs.filter((x) => !x.over && !x.health))
      out.push({ key: `idea:plan:${j.id}`, say: `Make the site programme for ${j.title}`, why: "The job is won, but no dates are set. You can change every step afterwards.", yes: "Make it", href: `/projects/${j.id}`, must: false, auto: "site", run: (a) => startPlan(a, j.id) });
  if (role === "project_manager" || role === "owner") {
    const have = await jobsWithSafety(ctx.studio.id);
    for (const j of day.jobs.filter((x) => !x.over && x.health && !have.has(x.id) && x.health.startOn <= addDays(D, 21)))
      out.push({ key: `idea:safety:${j.id}`, say: `Draft the safety papers for ${j.title}`, why: `${j.health!.startOn > D ? `Work starts on ${dayText(j.health!.startOn)}` : "Work has started"}, and the building usually asks for them. You check and approve each one.`, yes: "Draft them", href: `/projects/${j.id}/safety`, must: false, run: async (a) => { await startSafety(a, j.id); } });
  }

  if (can(role, "manage_procurement"))
    for (const d of (await noticesDue(ctx.studio.id)).filter((x) => x.by <= addDays(D, 21)).slice(0, 5))
      out.push({ key: `idea:notice:${d.id}:${d.days}`, say: `Tell the client about ${plural(d.days, "day")} lost: ${d.title}`, why: `${d.what}. ${d.by < D ? `The time for a notice ended on ${dayText(d.by)}.` : `The last day for a notice is ${dayText(d.by)}.`} It goes on the client's page, for them to agree.`, yes: "Put it on their page", href: `/projects/${d.leadId}/time`, must: true, run: (a) => sendNotice(a, d.id, d.days) });

  if (DOES.design.includes(role)) {
    // A size is enough to start: measured rooms are used when the survey has them.
    const bare = await db.select({ id: leads.id, title: leads.title, areaSqft: leads.areaSqft }).from(leads).leftJoin(designSets, eq(designSets.leadId, leads.id)).where(and(visibleLeads(ctx), eq(leads.stage, "design"), isNull(designSets.id), isNotNull(leads.areaSqft))).orderBy(leads.stageAt, leads.id).limit(5);
    for (const l of bare)
      out.push({ key: `idea:options:${l.id}:${l.areaSqft}`, say: `Make the first design options for ${l.title}`, why: "Two or three, within the budget, from your own catalogue. The client sees nothing until you share them.", yes: "Make them", href: `/leads/${l.id}/design`, must: false, auto: "design", run: (a) => makeOptions(a, l.id) });
  }

  if (can(role, "price_quotes")) {
    const fresh = day.quotes.filter((q) => q.status === "requested" && !q.draft && !q.totals.subtotalFils && (role !== "estimator" || !q.estimatorId || q.estimatorId === me)).slice(0, 10);
    const facts = fresh.length ? await db.select({ id: leads.id, areaSqft: leads.areaSqft, notes: leads.notes }).from(leads).where(inArray(leads.id, fresh.map((q) => q.leadId))) : [];
    for (const q of fresh) {
      const lead = facts.find((f) => f.id === q.leadId);
      if (lead && canDraft(q, lead, q.brief ?? lead.notes)) out.push({ key: `idea:draft:${q.id}:${(q.brief ?? "").length}`, say: `Make a first draft of ${q.number} for ${q.client}`, why: "From the brief, the size and your own prices. You check every line before anyone else sees a number.", yes: "Make the draft", href: `/quotes/${q.id}`, must: false, auto: "estimation", run: (a) => draftQuote(a, q.id).then(() => undefined) });
    }
  }

  // Only when the app has a mail account: otherwise a person sends the ready email.
  if (can(role, "manage_procurement") && mailReady()) {
    const { autoPass } = await moveRulesOf(db, ctx.studio.id);
    for (const p of await passesOf(actorOf(ctx)))
      if (p.status === "draft" && !p.missing.length && p.askBy <= addDays(D, 2)) out.push({ key: `idea:pass:${p.id}:${p.day}:${p.plate}`, say: `Ask ${p.gate.host ?? "the gate"} for a pass, ${p.direction} on ${dayText(p.day)}`, why: `${p.job}. The letter, the form and the papers go to ${p.gate.hostEmail}.`, yes: "Send it", href: `/logistics/passes/${p.id}`, must: false, ...(autoPass ? { auto: "site" as const } : {}), run: (a) => sendPass(a, p.id) });
  }

  if (can(role, "manage_procurement")) {
    const requests = (await listRfqs(ctx.studio.id, { open: true })).filter((r) => r.quoted > 0);
    const [book, scored] = await Promise.all([requests.length ? priceBook(ctx.studio.id) : undefined, listSuppliers(ctx.studio.id)]);
    const stock = (await fromStore(db, ctx.studio.id)).filter((x) => x.all), shelf = new Set(stock.map((x) => x.id));
    // Where Fitwise may take it from the store by itself, there is nothing to say yes to.
    const alone = stock.length > 0 && (await rulesOf(db, ctx.studio.id)).stock_first.on;
    if (!alone)
      for (const x of stock.filter((s) => s.soon && !s.asked).slice(0, 3))
        out.push({ key: `idea:store:${x.id}:${x.take}`, say: `Take ${qtyText(x.take, x.p.unit)} ${x.p.name} from your store`, why: `For ${x.job}. All of it is on the shelf, so nothing has to be bought.`, yes: "Keep it for this job", href: "/procurement/stock", must: false, run: (a) => takeForJob(a, x.id, x.take) });
    for (const d of (await readyToOrder(ctx.studio.id, shelf)).slice(0, 5))
      out.push({
        key: `idea:direct:${d.leadId}:${d.supplier.id}:${d.totalFils}:${d.items.map((i) => i.id.slice(0, 8)).join("+")}`,
        say: `Order ${listOf(d.items.map((i) => i.name))} from ${d.supplier.name} for ${moneyShort(d.totalFils)}`,
        why: `For ${d.job}. Ready-made, within the budget, at the price they confirmed on ${dayText(today(d.on))}. It has to be ordered by ${dayText(d.by)}.`,
        yes: "Make the order", href: `/procurement/projects/${d.leadId}`, must: false, auto: "buying",
        run: (x) => createDirectPo(x, d.leadId, d.supplier.id, d.items.map((i) => i.id), Object.fromEntries(d.items.map((i) => [i.id, i.fils]))),
      });
    for (const r of (await toRequest(ctx.studio.id, shelf, scored)).slice(0, 5)) {
      const what = listOf(r.items.map((i) => i.name));
      out.push({
        key: `idea:rfq:${r.leadId}:${r.trade}:${r.items.map((i) => i.id.slice(0, 8)).join("+")}:${r.suppliers.map((s) => s.id.slice(0, 8)).join("+")}`,
        say: `Ask ${r.suppliers.map((s) => s.name).join(", ").replace(/, ([^,]+)$/, " and $1")} to price ${what}`,
        why: `For ${r.job}. ${r.orderOn < D ? `It should have been ordered by ${dayText(r.orderOn)}` : `It has to be ordered by ${dayText(r.orderOn)}`} to arrive in time.${r.suppliers.length < day.settings.minQuotes ? ` You have only ${plural(r.suppliers.length, "supplier")} for this; your studio asks for ${day.settings.minQuotes} quotes.` : ""} Then send each one their link.`,
        yes: "Ask for prices", href: `/procurement/projects/${r.leadId}`, must: false, auto: "buying",
        run: (x) => createRfq(x, r.leadId, { title: what.slice(0, 200), dueOn: r.quotesOn, notes: null, itemIds: r.items.map((i) => i.id), supplierIds: r.suppliers.map((s) => s.id), once: true }),
      });
    }
    const looked = book ? await analyseAll(ctx.studio.id, requests.map((r) => r.id), { book, scored }) : null;
    for (const r of requests) {
      const a = looked?.get(r.id);
      // Too early: someone may still send a better quote.
      if (!a?.advice || (r.dueOn >= D && a.full.quotes.some((q) => q.status === "invited"))) continue;
      const name = (quoteId: string) => a.bids.find((b) => b.id === quoteId)!.supplier;
      const href = `/procurement/rfqs/${r.id}`;
      const { advice, asks } = a;
      if (r.dueOn >= D && asks.length && a.couldSaveFils && !a.asked.length) {
        const first = asks[0], item = a.items.find((i) => i.id === first.itemId)!;
        out.push({ key: `idea:bargain:${r.id}:${asks.map((x) => x.targetFils).join("+")}`, say: `Ask for better prices on ${r.title}, to save up to ${moneyShort(a.couldSaveFils)}`, why: `${plural(asks.length, "price")} above what you paid before, your budget or another quote. For example ${item.name}: ${money(first.rateFils)} from ${name(first.quoteId)}, ask ${money(first.targetFils)}.${a.terms.length ? ` Also asks ${listOf(a.terms.map((x) => x.supplier))} for more time to pay.` : ""} Then send each supplier their link.`, yes: "Ask them", href, must: false, auto: "buying", run: (x) => askSuppliers(x, r.id, asks, a.terms) });
        continue;
      }
      // Still talking: give them until the deadline, or three days.
      if (r.dueOn >= D && a.waiting.some((w) => Date.now() - w.createdAt.getTime() < 3 * 86_400_000)) continue;
      const from = [...new Set(Object.values(advice.picks))].map(name);
      const flags = awardFlags(advice.picks, a.bids.map((b) => ({ ...b, other: a.other[b.id] })), day.settings.minQuotes, D);
      out.push({ key: `idea:award:${r.id}:${advice.totalFils}:${Object.values(advice.picks).join("+")}`, say: `Buy ${r.title} from ${from.join(" and ")} for ${moneyShort(advice.totalFils)}`, why: `${advice.reason}. ${a.loweredFils ? `Asking brought prices down by ${moneyShort(a.loweredFils)}. ` : ""}${flags.length ? `Good to know: ${flags.join("; ")}. ` : ""}This makes ${from.length === 1 ? "a draft order" : `${from.length} draft orders`}.`, yes: from.length === 1 ? "Make the order" : "Make the orders", href, must: true, run: (x) => awardRfq(x, r.id, advice.picks, advice.reason) });
    }
    for (const o of day.orders.filter((x) => x.status === "draft"))
      out.push({ key: `idea:submit:${o.id}:${o.netFils}`, say: `Send ${o.number} on its way: ${o.supplier}, ${moneyShort(o.netFils)}`, why: `For ${o.job}. Within your limits it is approved at once. Above them a manager is asked first.`, yes: "Submit", href: `/procurement/orders/${o.id}`, must: false, run: (x) => submitPo(x, o.id) });
  }

  // Someone has more late work than they can finish, and a colleague in the same role has room.
  if (can(role, "manage_team"))
    for (const p of people.filter((x) => x.late >= 3 && !SELLING_ROLES.includes(x.role))) {
      const helper = people.filter((x) => x.role === p.role && !x.awayTill && x.id !== p.id && !x.late && x.tasks + 2 < p.tasks).sort((a, b) => a.tasks - b.tasks)[0];
      if (!helper) continue;
      const move = await db.select({ id: tasks.id, title: tasks.title }).from(tasks).where(and(eq(tasks.studioId, ctx.studio.id), eq(tasks.assigneeId, p.id), isNull(tasks.doneAt), lt(tasks.dueOn, D))).orderBy(tasks.dueOn, tasks.id).limit(2);
      out.push({ key: `idea:share:${move.map((t) => t.id).join("+")}:${helper.id}`, say: `Move ${plural(move.length, "late task")} from ${short(p.name)} to ${short(helper.name)}`, why: `${move.map((t) => `“${t.title}”`).join(" and ")}. ${short(p.name)} has ${p.late} late, ${short(helper.name)} none.`, yes: "Move them", href: "/tasks", must: false, auto: deptOf(p.role) ?? undefined, run: (a) => share(a, move.map((t) => t.id), p.id, helper.id) });
    }

  // The same thing was waved through again and again: offer to stop asking.
  if (can(role, "manage_team")) {
    const [done, rules] = await Promise.all([
      db.select({ dept: autoRuns.dept, n: sql<string>`count(*)` }).from(autoRuns).where(and(eq(autoRuns.studioId, ctx.studio.id), isNotNull(autoRuns.byId), gte(autoRuns.createdAt, new Date(Date.now() - 30 * 86_400_000)))).groupBy(autoRuns.dept),
      db.select().from(deptRules).where(eq(deptRules.studioId, ctx.studio.id)),
    ]);
    for (const { dept, n } of done)
      if (isDept(dept) && Number(n) >= 5 && !rules.some((r) => r.dept === dept && r.auto))
        out.push({ key: `idea:auto:${dept}`, say: `Let Fitwise do the routine steps in ${DEPTS[dept].label}`, why: `You and your team said yes ${n} times in 30 days. ${DEPTS[dept].routine.join(". ")}. Money and anything a client sees still waits for you.`, yes: "Switch it on", href: `/team/departments#${dept}`, must: false, run: (a) => setAuto(a, dept, true) });
  }

  // Asking the person who knows, instead of finding out too late.
  const asks: { key: string; to: string; leadId: string; say: string; why: string; body: string; href: string }[] = [];
  const pm = person(DOES.run);
  if (pm && pm.id !== me && (can(role, "manage_team") || role === "salesperson" || role === "sales_coordinator"))
    for (const j of day.jobs.filter((x) => !x.over && (x.health?.state === "late" || x.health?.blocked.length))) {
      const what = j.health!.blocked[0];
      const held = what?.blocker?.replace(/[.\s]+$/, "");
      asks.push({ key: `job:${j.id}:${(what ?? j.health!.now)?.name}`, to: pm.id, leadId: j.id, href: `/projects/${j.id}`, say: `Ask ${short(pm.name)} about ${j.title}`, why: what ? `It is held up: ${held}.` : `It is ${plural(j.health!.daysLate, "day")} late, at ${j.health!.now?.name}.`, body: what ? `${j.title} is held up: ${held}. What do you need from me to clear it?` : `${j.title} is ${plural(j.health!.daysLate, "day")} late at ${j.health!.now?.name}. When will it be done?` });
    }
  for (const q of day.quotes.filter((x) => (x.status === "requested" || x.status === "pricing") && x.estimatorId && x.estimatorId !== me && x.neededOn && x.neededOn <= D && (x.leadOwnerId === me || role === "sales_coordinator" || role === "sales_manager")))
    asks.push({ key: `price:${q.id}`, to: q.estimatorId!, leadId: q.leadId, href: `/quotes/${q.id}`, say: `Ask ${short(q.estimator ?? "the estimator")} for ${q.number}`, why: `${q.client} ${q.neededOn === D ? "needs the price today" : `has been waiting since ${dayText(q.neededOn!)}`}.`, body: `${q.client} is waiting for ${q.number}. Can it be ready today?` });
  if (asks.length) {
    // Asked in the last days already: give them time to answer.
    const sent = await db.select({ toId: notes.toId, leadId: notes.leadId }).from(notes).where(and(eq(notes.studioId, ctx.studio.id), eq(notes.fromId, me), gte(notes.createdAt, new Date(Date.now() - 3 * 86_400_000))));
    for (const a of asks) if (!sent.some((s) => s.toId === a.to && s.leadId === a.leadId)) out.push({ key: `idea:ask:${a.key}`, say: a.say, why: `${a.why} The message: “${a.body}”`, yes: "Send it", href: a.href, must: false, run: (actor) => sendNote(actor, { to: a.to, body: a.body, leadId: a.leadId }) });
  }
  const no = new Set(off.map((x) => x.key));
  return out.filter((i) => i.must || !no.has(i.key));
}

async function share(actor: Actor, ids: string[], from: string, to: string) {
  await db.transaction(async (tx) => {
    const moved = await tx.update(tasks).set({ assigneeId: to }).where(and(eq(tasks.studioId, actor.studioId), inArray(tasks.id, ids), eq(tasks.assigneeId, from), isNull(tasks.doneAt))).returning({ title: tasks.title });
    if (moved.length !== ids.length) fail("These tasks have changed. Reload the page.");
    await notify(tx, actor.studioId, [to], actor.userId, { title: `${plural(moved.length, "task")} for you`, detail: moved.map((t) => t.title).join(", ").slice(0, 160), href: "/tasks" });
    await notify(tx, actor.studioId, [from], actor.userId, { title: `Taken off your list: ${plural(moved.length, "task")}`, detail: `By ${actor.name}`, href: "/tasks" });
  });
}

/** A yes. Worked out again first: if anything about it changed since it was shown, nothing happens. */
export async function doIdea(ctx: StudioContext, key: string) {
  const idea = (await ideasOf(ctx)).find((i) => i.key === key);
  if (!idea) fail("This has changed since you saw it. Reload the page.");
  await idea.run(actorOf(ctx));
  // Remembered, so Fitwise can offer to take over what is waved through every time.
  if (idea.auto) await db.insert(autoRuns).values({ studioId: ctx.studio.id, dept: idea.auto, key: idea.key, say: idea.say, href: idea.href, byId: ctx.user.id }).onConflictDoUpdate({ target: [autoRuns.studioId, autoRuns.key], set: { byId: ctx.user.id, problem: null } });
}
export type IdeaCard = Omit<Idea, "run">;
export const cardOf = (i: Idea): IdeaCard => ({ key: i.key, say: i.say, why: i.why, yes: i.yes, href: i.href, must: i.must, covers: i.covers });
