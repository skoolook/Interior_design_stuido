import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  addInvoice,
  answerQuery,
  decideAside,
  decideInvoice,
  decidePo,
  deleteFile,
  endPo,
  markPoSent,
  payInvoice,
  recordReceipt,
  updateProgress,
} from "@/app/actions/procurement";
import { LIVE, PROGRESS_LABEL, PROGRESS_STEPS, addDays, billableNet, lineTotal, money, qtyText, today } from "@/lib/procurement";
import { FILE_KIND_LABEL, SITE_FILE_KINDS, fileSize } from "@/lib/files";
import { approvedForLines } from "@/lib/instead-service";
import { getOrder, getPriceAlerts, listFiles, procurementContext } from "@/lib/procurement-data";
import { readDone, readMore } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { ActionForm } from "@/components/action-form";
import { KeptNote } from "@/components/me";
import { PhotosField } from "@/components/photos-field";
import { ShareLink } from "@/components/share-link";
import { Alert, Card, Field, Input, PageHeader, Select, Textarea, cx } from "@/components/ui";
import { arrangePickup } from "@/app/actions/moves";
import { sendHeld } from "@/app/actions/stock";
import { TRUCKS } from "@/lib/logistics";
import { pickupOf, seesMoves } from "@/lib/move-service";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { fileKindEnum, users } from "@/db/schema";
import { Tag } from "../../../leads/badges";
import { Empty, EventLog, PoTag, Section, Table, buttonLink, num, td } from "../../parts";
import { risksOf, safetyOf, stepsOf } from "@/lib/supply";
import { openFacts } from "@/lib/supply-service";
import { Risks, SafetyTag, Track } from "../../desk/track";
import { AllCame } from "./all-came";
import { SameCheck } from "./same-check";
import { DraftForm } from "./draft-form";
import { FileForm } from "./file-form";
import { speaksForOwner } from "@/lib/authority";
import { getStudioSettings } from "@/lib/lead-data";

export const metadata: Metadata = { title: "Purchase order" };
/** Kept in English, and shown in the reader's language. */
const REJECTED = ["Damaged", "Wrong item", "Wrong colour or finish", "Wrong size", "Poor quality", "More than ordered"];

export default async function OrderPage({ params }: PageProps<"/procurement/orders/[id]">) {
  const { ctx, studioId, costs, manage, approve, receive } = await procurementContext();
  const data = await getOrder(studioId, (await params).id);
  if (!data) notFound();
  const { po, supplier, job, lines, receipts, invoices, events, rfqNumber } = data;
  const seeKinds = costs ? fileKindEnum.enumValues : SITE_FILE_KINDS;
  const addKinds = manage ? fileKindEnum.enumValues : receive ? SITE_FILE_KINDS : [];
  const files = await listFiles(po.id, seeKinds);
  const alerts = costs && (po.status === "draft" || po.status === "pending_approval") ? await getPriceAlerts(studioId, po.id) : [];
  const waits = po.status === "pending_approval" && po.ownerSays;
  const [levels, checker] = waits ? await Promise.all([getStudioSettings(studioId), po.checkedById ? db.select({ name: users.name }).from(users).where(eq(users.id, po.checkedById)).then((r) => r[0]?.name) : undefined]) : [null, undefined];
  const boss = speaksForOwner(levels, { id: ctx.user.id, role: ctx.role });
  const now = today();
  const speaks = await tongue(), { t, day, qty, list, ago, around, back } = speaks;
  const truck = LIVE.includes(po.status) ? await pickupOf(po.id) : null;
  const live = LIVE.includes(po.status);
  const complete = lines.every((l) => l.due <= 0);
  const track = manage && !complete && (po.status === "approved" || live) ? (await openFacts(studioId, po.id))[0] : null;
  const comma = speaks.lang === "ar" ? "،" : ",";
  const due = po.promisedOn ?? po.expectedOn;
  const late = live && !complete && due && due < now;
  const slipped = live && !complete && po.promisedOn && po.expectedOn && po.promisedOn > po.expectedOn;
  const draft = po.status === "draft";
  const approved = receive && live && !complete ? await approvedForLines(lines) : {};
  const aside = receipts.flatMap((r) => r.lines.filter((l) => l.instead && l.outcome !== "back" && l.outcome !== "taken").map((l) => ({ ...l, number: r.number, line: lines.find((x) => x.id === l.poLineId)! })));

  return (
    <div {...around}>
      <Link href={`/procurement/projects/${po.leadId}`} className="text-sm text-neutral-600 hover:text-neutral-900">{back} <bdi>{job}</bdi></Link>
      <div className="mt-2" />
      <PageHeader
        title={`${po.number}: ${supplier.name}`}
        description={rfqNumber ? t("From {number}", { number: rfqNumber }) : t("Ordered without a quote request")}
        actions={
          <div className="flex items-center gap-3">
            <PoTag status={po.status} speaks={speaks} />
            {live && complete && <Tag tone="solid">{t("Fully delivered")}</Tag>}
            {costs && !draft && (
              <a href={`/po/${po.token}`} target="_blank" rel="noreferrer" className={cx(buttonLink, "border border-neutral-300 bg-white hover:bg-neutral-50")}>{t("View and print")}</a>
            )}
          </div>
        }
      />

      <div className="mb-6 space-y-3 empty:hidden">
        {truck && <Alert kind="ok">{truck.plate ? t("Collected on {day} with a {truck}, {plate}.", { day: day(truck.day), truck: t(TRUCKS[truck.kind].label), plate: truck.plate }) : t("Collected on {day} with a {truck}, still to be hired.", { day: day(truck.day), truck: t(TRUCKS[truck.kind].label) })}{seesMoves(ctx) && <> <Link className="link" href={`/logistics?at=${truck.id}#${truck.id}`}>{t("Open the trip")}</Link></>}</Alert>}
        {supplier.collect && !complete && manage && LIVE.includes(po.status) && (
          <details className="rounded-2xl border border-neutral-200 bg-white px-4 py-3">
            <summary className="cursor-pointer font-medium">{truck?.time ? t("Pickup agreed for {day} at {time}", { day: day(truck.day), time: truck.time }) : t("Set the pickup time")}</summary>
            <ActionForm action={arrangePickup} hidden={{ id: po.id }} buttons={[{ label: "Arrange it" }]} className="mt-3">
              <div className="flex flex-wrap gap-3"><Field label={t("Day")}><Input type="date" name="day" required min={today()} defaultValue={truck?.day ?? due ?? ""} /></Field><Field label={t("Time")}><Input type="time" name="time" required defaultValue={truck?.time ?? "09:00"} /></Field></div>
              <p className="text-sm text-neutral-600">{t("They get a message with the time, the truck and the place.")}</p>
            </ActionForm>
          </details>
        )}
        {late && <Alert kind="error">{t("Delivery was due on {day} and is late.", { day: day(due) })}</Alert>}
        {!late && slipped && <Alert kind="error">{t("The supplier promises {day}, later than the {day2} you ordered for.", { day: day(po.promisedOn), day2: day(po.expectedOn) })}</Alert>}
        {alerts.length > 0 && (
          <div className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">
            <p className="font-medium">{alerts.length === 1 ? t("You have paid less for this item in the last year:") : t("You have paid less for these items in the last year:")}</p>
            <ul className="mt-1 list-disc pl-5">
              {alerts.map((a, n) => (
                <li key={n}>
                  <bdi>{a.name}</bdi>: {t("{sum} from {who}, against {all} here. Difference {off}.", { sum: money(a.best.rateFils), who: a.best.supplier, all: money(a.rateFils), off: money(a.savingFils) })}
                </li>
              ))}
            </ul>
          </div>
        )}
        {po.query && live && (
          <div className="rounded-2xl border border-red-200 bg-white p-4 text-sm">
            <p className="font-medium text-red-700">{t("The supplier says something isn't right")}</p>
            <p className="mt-1"><bdi>{po.query}</bdi></p>
            {manage && <ActionForm action={answerQuery} hidden={{ id: po.id }} className="mt-3 space-y-3" buttons={[{ label: "Send the answer" }]}><Field label={t("Your answer")} hint={t("They read it on the order. If the order itself has to change, cancel it and make a new one.")}><Input name="answer" required maxLength={1000} /></Field></ActionForm>}
          </div>
        )}
        {costs && po.singleReason && <Alert kind="ok">{t("Only one supplier was asked. Why")}: <bdi>{po.singleReason}</bdi></Alert>}
        {po.closeReason && <Alert kind="ok">{po.status === "cancelled" ? t("Cancelled") : t("Closed")}: <bdi>{po.closeReason}</bdi></Alert>}
      </div>

      {aside.length > 0 && (
        <Section id="aside" title={t("Set aside: not what the client approved")} aside={<span className="text-sm text-neutral-600">{t("Don't fit it yet")}</span>}>
          <ul className="divide-y divide-neutral-100">
            {aside.map((a) => (
              <li key={a.receiptId + a.poLineId} className="space-y-4 p-5 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{qty(a.rejected, a.line.unit)} <bdi>{a.instead}</bdi></p>
                    <p className="text-neutral-600">{t("came in place of {what}, {number}", { what: a.line.name, number: a.number })}</p>
                  </div>
                  <Tag tone="amber">{a.outcome === "asked" ? t("Waiting for the client") : t("To decide")}</Tag>
                </div>
                {a.outcome === "asked" ? <p className="text-neutral-600">{t("When the client says yes it is booked in by itself. After a no it goes back, and the right one is still due.")} <Link className="link" href={`/projects/${po.leadId}/site#questions`}>{t("See the question")}</Link></p> : manage && (
                  <div className="grid gap-5 lg:grid-cols-2">
                    <ActionForm action={decideAside} hidden={{ receiptId: a.receiptId, lineId: a.poLineId }} buttons={[{ label: "Ask the client", intent: "ask" }]}>
                      <Field label={t("What the client reads")}><Input name="title" required maxLength={300} defaultValue={`${a.instead} in place of ${a.line.name}`} /></Field>
                      <Field label={t("Why, in your words (optional)")} hint={t("The photos from the delivery are added by themselves.")}><Textarea name="detail" rows={2} maxLength={2000} /></Field>
                      <Field label={t("Answer by")}><Input name="dueOn" type="date" required min={now} defaultValue={addDays(now, 2)} /></Field>
                    </ActionForm>
                    <div className="rounded-2xl bg-neutral-50 p-4">
                      <p className="font-medium">{t("Or send it back")}</p>
                      <p className="mb-3 mt-1 text-neutral-600">{t("{what} stays due from {who}. If the site needs a gate pass out, it is prepared by itself.", { what: a.line.name, who: supplier.name })}</p>
                      <ActionForm action={decideAside} hidden={{ receiptId: a.receiptId, lineId: a.poLineId }} buttons={[{ label: "Send it back", intent: "back", variant: "secondary" }]} />
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {costs && po.status === "pending_approval" && (
        <Section title={t("Needs approval")}>
          <div className="space-y-4 p-5">
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {po.approvalReasons.map((r) => <li key={r} dir="auto" className="rtl:text-right">{readMore(speaks, r)}</li>)}
              {!rfqNumber && <li>{t("No other suppliers were asked to quote")}</li>}
            </ul>
            {po.checkedAt && <p className="text-sm">{t("{who} has checked it. It waits for the owner.", { who: checker ?? "" })}</p>}
            {approve && (boss || !po.ownerSays || !po.checkedById) ? (
              <ActionForm action={decidePo} hidden={{ id: po.id }} buttons={[{ label: po.ownerSays && !boss ? "Checked, ask the owner" : "Approve", intent: "approve" }, { label: "Send back", intent: "reject", variant: "danger" }]}>
                <Field label={t("Note")} hint={t("Needed if you send it back.")}><Textarea name="note" rows={2} /></Field>
              </ActionForm>
            ) : (
              <p className="text-sm text-neutral-600">{t(po.ownerSays ? "The owner has to approve it." : "An owner or sales manager has to approve it.")}</p>
            )}
          </div>
        </Section>
      )}

      {track && (
        <Section title={t("On its way")} aside={<SafetyTag safety={safetyOf(risksOf(track, now))} t={t} />}>
          <div className="p-5"><Track steps={stepsOf(track, now)} speaks={speaks} /><Risks risks={risksOf(track, now, speaks)} /><p className="mt-4 text-sm"><Link className="link" href="/procurement/desk">{t("What to say to the supplier")}</Link></p></div>
        </Section>
      )}

      {manage && (po.status === "approved" || live) && (
        <Section title={po.status === "approved" ? t("Send it to the supplier") : t("Supplier's link")}>
          <div className="space-y-4 p-5">
            {po.status === "approved" ? (
              <>
                <p className="text-sm text-neutral-600">{t("Mark it as sent to switch on the supplier's link, then share it. They can confirm the order and update delivery there without signing in.")}</p>
                <ActionForm action={markPoSent} hidden={{ id: po.id }} buttons={[{ label: "Mark as sent" }]} />
              </>
            ) : (
              <>
                <ShareLink
                  speak
                  path={`/po/${po.token}`}
                  subject={`Purchase order ${po.number} from ${ctx.studio.name}`}
                  message={`Hello, please confirm purchase order ${po.number} from ${ctx.studio.name} here:`}
                  phone={supplier.phone}
                  email={supplier.email}
                />
                <p className="text-sm text-neutral-600">
                  {po.acknowledgedAt ? t("Confirmed by {who}, {time}.", { who: po.acknowledgedBy ?? "", time: ago(po.acknowledgedAt) }) : t("Not confirmed by the supplier yet.")}
                </p>
              </>
            )}
          </div>
        </Section>
      )}

      {draft && manage ? (
        <Section title={t("Draft order")}><div className="p-5"><DraftForm po={po} lines={lines} /></div></Section>
      ) : (
        <Section title={t("Items")}>
          <Table
            label={t("Order lines")}
            head={[t("Item"), { label: t("Ordered"), right: true }, { label: t("Accepted"), right: true }, { label: t("Still due"), right: true }, ...(costs ? [{ label: t("Rate"), right: true as const }, { label: t("Amount"), right: true as const }] : [])]}
          >
            {lines.map((l) => (
              <tr key={l.id}>
                <td className={td}><span className="font-medium"><bdi>{l.name}</bdi></span>{l.spec && <span className="block text-xs text-neutral-500"><bdi>{l.spec}</bdi></span>}{l.code && <span className="block text-xs text-neutral-500">{t("Code")} <bdi>{l.code}</bdi></span>}</td>
                <td className={num}>{qty(l.quantity, l.unit)}</td>
                <td className={num}>{qtyText(l.accepted)}</td>
                <td className={num}>{qtyText(l.due)}</td>
                {costs && <><td className={num}>{money(l.rateFils)}</td><td className={num}>{money(lineTotal(l.quantity, l.rateFils))}</td></>}
              </tr>
            ))}
          </Table>
          <dl className="grid gap-x-6 gap-y-3 border-t border-neutral-200 p-5 text-sm sm:grid-cols-3">
            {(
              [
                [t("Deliver by"), day(po.expectedOn)],
                [t("Supplier promises"), day(po.promisedOn)],
                [t("Progress"), t(PROGRESS_LABEL[po.progress])],
                [t("Deliver to"), po.deliveryAddress ?? "—"],
                ...(costs
                  ? [
                      [t("Payment terms"), po.paymentTerms ?? "—"],
                      [t("Advance"), `${po.advancePct}%`],
                      [t("Discount"), money(po.discountFils)],
                      [t("Delivery charge"), money(po.deliveryFils)],
                      [t("Total"), `${money(po.netFils)} + ${money(po.vatFils)} VAT = ${money(po.totalFils)}`],
                    ]
                  : []),
              ] as [string, string][]
            ).map(([k, v]) => (
              <div key={k}><dt className="text-neutral-500">{k}</dt><dd className="font-medium"><bdi>{v}</bdi></dd></div>
            ))}
          </dl>
        </Section>
      )}

      {live && !complete && receive && (
        <Section title={t("Check in a delivery")}>
          <div className="p-5">
            {/* A new key after each delivery resets the quantities to what is still due. */}
            <ActionForm key={receipts.length} action={recordReceipt} hidden={{ id: po.id }} buttons={[{ label: "Record delivery" }]}
              keepAs={{ kind: "receipt", label: t("The delivery for {number}", { number: po.number }), same: po.id, says: Object.fromEntries([["receivedOn", t("Delivered on")], ["deliveryNoteNo", t("Delivery note")], ...lines.flatMap((l) => [[`accepted:${l.id}`, t("{what}, accepted", { what: l.name })], [`rejected:${l.id}`, t("{what}, rejected", { what: l.name })], [`reason:${l.id}`, t("Why")], [`instead:${l.id}`, t("What came instead")], [`code:${l.id}`, t("Code on the box")]]), ["note", t("Notes")]]) }}>
              <KeptNote kind="receipt" same={po.id}>{t("A delivery for this order is kept on this phone and will be sent by itself. If you record again before that, it takes its place.")}</KeptNote>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("Delivered on")}><Input name="receivedOn" type="date" max={now} defaultValue={now} required /></Field>
                <Field label={t("Delivery note no.")}><Input name="deliveryNoteNo" /></Field>
                <Field label={t("Where is it now?")}><Select name="place" defaultValue="site"><option value="site">{t("On site")}</option><option value="store">{t("In our store, for this job")}</option></Select></Field>
              </div>
              <AllCame due={Object.fromEntries(lines.filter((l) => l.due > 0).map((l) => [l.id, l.due]))} />
              <ul className="divide-y divide-neutral-200 rounded-xl border border-neutral-200">
                {lines.filter((l) => l.due > 0).map((l) => (
                  <li key={l.id} className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-[1fr_7rem_7rem_12rem] sm:items-end">
                    <div className="col-span-2 text-sm sm:col-span-1">
                      <p className="font-medium"><bdi>{l.name}</bdi></p>
                      <p className="text-neutral-500">{t("{amount} due", { amount: qty(l.due, l.unit) })}</p>
                      {l.code && <p className="text-neutral-500">{t("Ordered code")} <bdi className="font-medium text-neutral-900">{l.code}</bdi></p>}
                    </div>
                    <Field label={t("Accepted")}><Input name={`accepted:${l.id}`} inputMode="decimal" placeholder="0" aria-label={t("Accepted quantity of {what}", { what: l.name })} /></Field>
                    <Field label={t("Rejected")}><Input name={`rejected:${l.id}`} inputMode="decimal" placeholder="0" aria-label={t("Rejected quantity of {what}", { what: l.name })} /></Field>
                    <div className="col-span-2 sm:col-span-1">
                      <Field label={t("Why rejected")}>
                        <Select name={`reason:${l.id}`} defaultValue="" aria-label={t("Why {what} was rejected", { what: l.name })}>
                          <option value="">—</option>
                          {REJECTED.map((r) => <option key={r} value={r}>{t(r)}</option>)}
                        </Select>
                      </Field>
                    </div>
                    {l.code && <div className="col-span-2 sm:col-span-4"><Field label={t("Code on the box")} hint={t("Type what is printed on it. Another code is another product, and Fitwise says so before it counts.")}><Input name={`code:${l.id}`} maxLength={100} autoCapitalize="characters" aria-label={t("Code on the box of {what}", { what: l.name })} /></Field></div>}
                    {approved[l.id] && <SameCheck lineId={l.id} name={l.name} approved={{ ...approved[l.id], on: day(approved[l.id].on) }} />}
                  </li>
                ))}
              </ul>
              <PhotosField label={t("Photos of the delivery (optional)")} max={4} />
              <Field label={t("Notes")}><Textarea name="note" rows={2} /></Field>
            </ActionForm>
          </div>
        </Section>
      )}

      {receipts.length > 0 && (
        <Section title={t("Deliveries received")}>
          <ul className="divide-y divide-neutral-100">
            {receipts.map((r) => (
              <li key={r.id} className="px-5 py-3 text-sm">
                <p className="font-medium">{list([r.number, day(r.receivedOn), r.deliveryNoteNo && t("delivery note {number}", { number: r.deliveryNoteNo })])}</p>
                <ul className="mt-1 text-neutral-600">
                  {r.lines.map((l) => {
                    const line = lines.find((x) => x.id === l.poLineId);
                    return (
                      <li key={l.poLineId}>
                        <bdi>{line?.name}</bdi>: {t("{amount} accepted", { amount: qty(l.accepted, line?.unit) })}
                        {l.rejected > 0 && <span className="text-red-700">{comma} {t("{amount} rejected", { amount: qty(l.rejected, line?.unit) })} ({l.instead ? t("{what} came", { what: l.instead }) : l.rejectReason && t(l.rejectReason)})</span>}
                        {r.inStore && !r.sentOn && l.sent > 0 && <span>{comma} {t("{amount} gone to site", { amount: qty(l.sent, line?.unit) })}</span>}
                        {l.outcome === "taken" && <span>. {t("The client took {what} instead", { what: l.instead! })}</span>}
                      </li>
                    );
                  })}
                </ul>
                {r.note && <p className="mt-1"><bdi>{r.note}</bdi></p>}
                {r.inStore && r.sentOn && <p className="mt-1 text-neutral-600">{t("Went from the store to site on {day}", { day: day(r.sentOn) })}</p>}
                {r.inStore && !r.sentOn && r.lines.some((l) => l.accepted > l.sent) && <div className="mt-2 flex flex-wrap items-center gap-3"><Tag tone="amber">{t("Waiting in the store")}</Tag>{receive && <ActionForm action={sendHeld} hidden={{ id: r.id }} buttons={[{ label: "It went to site", variant: "secondary" }]}>{null}</ActionForm>}</div>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title={t("Files")} aside={<span className="text-sm text-neutral-500">{costs ? t("Delivery notes, photos, invoices") : t("Delivery notes, photos")}</span>}>
        {files.length === 0 && <Empty>{t("No files yet.")}</Empty>}
        <ul className="divide-y divide-neutral-100">
          {files.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
              <div className="min-w-0">
                <a href={`/procurement/files/${f.id}`} target="_blank" rel="noreferrer" className="break-all link"><bdi>{f.name}</bdi></a>
                <p className="text-xs text-neutral-500">
                  {t(FILE_KIND_LABEL[f.kind])} · <bdi>{fileSize(f.size)}</bdi> · <bdi>{f.uploadedBy ?? t("Former member")}</bdi>{comma} {ago(f.createdAt)}
                </p>
              </div>
              {(approve || f.uploadedById === ctx.user.id) && (
                <ActionForm action={deleteFile} hidden={{ id: f.id }} buttons={[{ label: "Remove", variant: "ghost", confirm: t("Remove {what}?", { what: f.name }) }]} />
              )}
            </li>
          ))}
        </ul>
        {addKinds.length > 0 && <div className="border-t border-neutral-200 p-5"><FileForm poId={po.id} kinds={addKinds} /></div>}
      </Section>

      {costs && (live || po.status === "closed") && (
        <Section
          id="invoices"
          title={t("Invoices")}
          aside={<span className="text-sm text-neutral-600">{t("{sum} approved of {all} billable so far", { sum: money(data.billedFils), all: money(billableNet(po, data.acceptedFils)) })}</span>}
        >
          {invoices.length === 0 && <Empty>{t("No invoices yet.")}</Empty>}
          <ul className="divide-y divide-neutral-100">
            {invoices.map((i) => (
              <li key={i.id} className="space-y-3 p-5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p>
                    <span className="font-medium"><bdi>{i.invoiceNo}</bdi></span> · {list([day(i.invoicedOn), i.dueOn && t("due {day}", { day: day(i.dueOn) })])}{" "}
                    <Tag tone={{ pending: "amber", approved: "solid", paid: "solid", rejected: "red" }[i.status] as "amber" | "solid" | "red"}>
                      {t({ pending: "To check", approved: "Approved", paid: "Paid", rejected: "Rejected" }[i.status])}
                    </Tag>
                  </p>
                  <p className="tabular-nums"><bdi>{money(i.netFils)} + {money(i.vatFils)}</bdi> {t("VAT")}</p>
                </div>
                {i.issues.length > 0 && <Alert kind="error">{t("Doesn't match: {what}", { what: i.issues.map((x) => readMore(speaks, x)).join("; ") })}</Alert>}
                {i.status === "pending" && i.issues.length === 0 && <p className="font-medium text-neutral-900">{t("Matches the order and the goods accepted.")}</p>}
                {i.decisionReason && <p className="text-neutral-600">{t("Reason")}: <bdi>{i.decisionReason}</bdi></p>}
                {i.paidOn && <p className="text-neutral-600">{t("paid {day}, ref {no}", { day: day(i.paidOn), no: i.paymentRef ?? "" })}</p>}
                {approve && i.status === "pending" && (
                  <ActionForm action={decideInvoice} hidden={{ id: i.id }} buttons={[{ label: "Approve", intent: "approve" }, { label: "Reject", intent: "reject", variant: "danger" }]}>
                    <Field label={t("Reason")} hint={i.issues.length ? t("Needed either way, because it doesn't match.") : t("Needed if you reject it.")}><Input name="reason" /></Field>
                  </ActionForm>
                )}
                {approve && i.status === "approved" && (
                  <ActionForm action={payInvoice} hidden={{ id: i.id }} buttons={[{ label: "Mark as paid" }]}>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label={t("Paid on")}><Input name="paidOn" type="date" max={now} defaultValue={now} required /></Field>
                      <Field label={t("Transfer or cheque no.")}><Input name="paymentRef" required /></Field>
                    </div>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
          {manage && (
            <details className="border-t border-neutral-200 p-5">
              <summary className="text-sm font-semibold">{t("Add an invoice")}</summary>
              <ActionForm action={addInvoice} hidden={{ id: po.id }} buttons={[{ label: "Add invoice" }]} className="mt-4" resetOnOk>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label={t("Invoice no.")}><Input name="invoiceNo" required maxLength={100} /></Field>
                  <Field label={t("Invoice date")}><Input name="invoicedOn" type="date" max={now} required /></Field>
                  <Field label={t("Payment due")}><Input name="dueOn" type="date" /></Field>
                  <Field label={t("Amount before VAT (AED)")}><Input name="netFils" inputMode="decimal" required /></Field>
                  <Field label={t("VAT (AED)")} hint={t("{n}% on this order", { n: po.vatPct })}><Input name="vatFils" inputMode="decimal" /></Field>
                </div>
              </ActionForm>
            </details>
          )}
        </Section>
      )}

      {manage && live && !complete && (
        <Card className="mb-6">
          <details>
            <summary className="font-semibold">{t("Update delivery progress")}</summary>
            <ActionForm action={updateProgress} hidden={{ id: po.id }} buttons={[{ label: "Save update" }]} className="mt-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("Progress")}>
                  <Select name="progress" defaultValue={po.progress}>{PROGRESS_STEPS.map((p) => <option key={p} value={p}>{t(PROGRESS_LABEL[p])}</option>)}</Select>
                </Field>
                <Field label={t("Supplier now promises")}><Input name="promisedOn" type="date" defaultValue={po.promisedOn ?? ""} /></Field>
              </div>
              <Field label={t("Note")}><Input name="note" /></Field>
            </ActionForm>
          </details>
        </Card>
      )}

      {manage && po.status !== "cancelled" && po.status !== "closed" && (
        <Card className="mb-6">
          <details>
            <summary className="font-semibold">{t("Cancel or close this order")}</summary>
            <ActionForm
              action={endPo}
              hidden={{ id: po.id }}
              className="mt-4"
              buttons={[
                ...(receipts.length === 0 ? [{ label: "Cancel order", intent: "cancel", variant: "danger" as const, confirm: t("Cancel {no}?", { no: po.number }) }] : []),
                ...(live ? [{ label: "Close order", intent: "close", variant: "secondary" as const, confirm: t("Close {no}? Anything not delivered goes back on the schedule.", { no: po.number }) }] : []),
              ]}
            >
              <Field label={t("Reason")} hint={t("Items that haven't arrived go back on the schedule to buy elsewhere.")}><Input name="reason" required /></Field>
            </ActionForm>
          </details>
        </Card>
      )}

      {costs && <Section title={t("History")}><EventLog events={events.map((e) => ({ ...e, body: readDone(speaks, e.body) }))} ago={ago} none={t("Nothing yet.")} /></Section>}
    </div>
  );
}
