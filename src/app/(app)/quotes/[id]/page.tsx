import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { askForProduct, makeDraft, reviewQuote, reviseQuote, sendQuote } from "@/app/actions/studio";
import { requireStudio } from "@/lib/auth";
import type { quotations } from "@/db/schema";
import { PROJECT_TYPE_LABEL, SCOPE_LABEL, SALES_DESK, aed } from "@/lib/leads";
import { lineTotal, money, moneyShort, today } from "@/lib/procurement";
import { talkOf } from "@/lib/negotiation-service";
import { EDITABLE, byRoom, offFor, worstMargin } from "@/lib/quotes";
import { suggestRisk } from "@/lib/survey";
import { surveyOf } from "@/lib/survey-service";
import { LEVEL_LABEL, levelIn } from "@/lib/levels";
import { can } from "@/lib/roles";
import { levelFor, segmentInfo, segmentOf } from "@/lib/segments";
import { suggest, suggestRooms } from "@/lib/room-service";
import { readable } from "@/lib/made";
import type { Tongue } from "@/lib/say";
import { tongue } from "@/lib/tongue";
import { getQuote } from "@/lib/studio-data";
import { waNumber } from "@/lib/uae";
import { ActionForm } from "@/components/action-form";
import { CopyLink } from "@/components/copy-link";
import { Material } from "@/components/material";
import { DesignIdeas } from "@/components/room/design-ideas";
import { Alert, Card, Field, Input } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { LinePic, Picture } from "../../catalogue/picture";
import { Section, linkClass } from "../../procurement/parts";
import { QuoteTag, QuoteTrack } from "../parts";
import { BeforeItGoes } from "./check";
import { quoteCheck } from "@/lib/library-service";
import { QuoteEditor } from "./editor";
import { Talk } from "./talk";
import { speaksForOwner } from "@/lib/authority";
import { getStudioSettings } from "@/lib/lead-data";

export const metadata: Metadata = { title: "Quotation" };

function DraftCard({ draft, raw, speaks }: { speaks: Tongue; draft: NonNullable<typeof quotations.$inferSelect.draft>; raw: boolean }) {
  const { t, ago } = speaks;
  return (
    <Card className="mb-6 p-6">
      <h2 className="text-lg font-semibold tracking-tight">{draft.by === "Fitwise" ? t("Fitwise made this draft") : t("This started as a draft")}</h2>
      <p className="mt-1 text-neutral-600">{t("Made {when}.", { when: ago(new Date(draft.at)) })}{raw && ` ${t("Sales sees no numbers until you save it, and the client none until it is sent.")}`}</p>
      {draft.ask.length > 0 && (
        <>
          <h3 className="mt-5 text-sm font-semibold">{t("Decide these first")}</h3>
          <ul className="mt-2 list-disc space-y-1.5 ps-5 text-sm">{draft.ask.map((a) => <li key={a}>{readable(speaks, a)}</li>)}</ul>
        </>
      )}
      <details className="mt-5 text-sm">
        <summary className="font-medium">{t("Where each number comes from")}</summary>
        <ul className="mt-3 divide-y divide-neutral-100">{draft.lines.map((l, n) => <li key={n} className="py-2"><bdi className="font-medium">{l.name}</bdi>{l.room && <span className="text-neutral-600">{t(", {room}", { room: t(l.room) })}</span>}<span className="block text-neutral-600">{readable(speaks, l.why)}</span></li>)}</ul>
      </details>
    </Card>
  );
}

export default async function QuotePage({ params, searchParams }: PageProps<"/quotes/[id]">) {
  const ctx = await requireStudio(), { swap } = await searchParams;
  const data = await getQuote(ctx, (await params).id);
  if (!data) notFound();
  const { quote: q, lead, client, lines, totals, versions } = data;
  const speaks = await tongue(), { t, day, ago, qty, around, back } = speaks;
  const price = can(ctx.role, "price_quotes");
  const costs = can(ctx.role, "view_costs");
  const editing = price && EDITABLE.includes(q.status);
  const levels = editing || q.ownerSays ? await getStudioSettings(ctx.studio.id) : null, boss = speaksForOwner(levels, { id: ctx.user.id, role: ctx.role });
  const sells = SALES_DESK.includes(ctx.role);
  const asks = !editing && sells && EDITABLE.includes(q.status);
  const segment = segmentOf(lead);
  const level = levelFor(lead);
  const [talk, survey] = await Promise.all([talkOf(q), editing ? surveyOf(lead.id) : null]);
  const marginAt = (net: number) => { const off = offFor(q, lines, net); return off == null ? null : worstMargin({ ...q, offFils: off }, lines, ctx.studio.minMarginPct); };
  const [ideas, rooms] = await Promise.all([
    asks ? suggest(ctx.studio.id, lines.flatMap((l) => (l.productId ? [{ productId: l.productId, room: l.room ?? "", quantity: l.quantity }] : [])), false, 8, level) : [],
    lines.length === 0 && EDITABLE.includes(q.status) ? suggestRooms(ctx.studio.id, segment, level, lead.areaSqft ? lead.areaSqft * 0.0929 : null) : [],
  ]);
  // Before the client says yes, everything on it has to be real: to be had, at that price, within the budget.
  const check = (price || sells) && lines.length > 0 && [...EDITABLE, "review", "ready", "sent"].includes(q.status) ? await quoteCheck(q, lines, totals.netFils, lead.budgetMaxAed ? lead.budgetMaxAed * 100 : null, costs) : null;
  const phone = waNumber(client.phone);
  const message = encodeURIComponent(q.lang === "ar" ? `مرحباً ${client.name}، إليكم عرض السعر ${q.number} من ${ctx.studio.name}: ` : `Hello ${client.name}, here is your proposal ${q.number} from ${ctx.studio.name}: `);

  return (
    <div {...around}>
      <Link href="/quotes" className="text-sm text-neutral-600 hover:text-neutral-900">{back} {t("Quotations")}</Link>
      <Material id={lead.id} className="mt-3 h-20 rounded-3xl sm:h-28" />
      <div className="mb-6 mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl"><bdi>{lead.title}</bdi></h1>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-neutral-600">
            {t("{no}, version {n}", { no: q.number, n: q.version })} <QuoteTag status={q.status} t={t} />
            {versions.filter((v) => v.id !== q.id).map((v) => <Link key={v.id} className={linkClass} href={`/quotes/${v.id}`}>{t("Version {n}", { n: v.version })}</Link>)}
          </p>
        </div>
        <p className="sm:text-end"><span className="block text-3xl font-semibold tracking-tight tabular-nums">{moneyShort(totals.netFils)}</span><span className="text-sm text-neutral-600">{t("before VAT")}</span></p>
      </div>
      <div className="mb-6"><QuoteTrack status={q.status} t={t} /></div>

      <Card className="mb-6 p-5 text-sm">
        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4 [&_dd]:font-medium [&_dt]:text-neutral-600">
          <div><dt>{t("Client")}</dt><dd><Link className={linkClass} href={`/leads/${lead.id}`}><bdi>{client.name}</bdi></Link></dd></div>
          <div><dt>{t("Job")}</dt><dd>{speaks.lang === "ar" ? speaks.list([t(PROJECT_TYPE_LABEL[lead.projectType]), t(SCOPE_LABEL[lead.scope]), lead.areaSqft && t("{n} sq ft", { n: lead.areaSqft.toLocaleString("en-US") })]) : <>{PROJECT_TYPE_LABEL[lead.projectType]}, {SCOPE_LABEL[lead.scope].toLowerCase()}{lead.areaSqft && `, ${lead.areaSqft.toLocaleString("en-US")} sq ft`}</>}</dd></div>
          <div><dt>{t("Client's budget")}</dt><dd>{lead.budgetMaxAed ? t("up to {sum}", { sum: aed(lead.budgetMaxAed) }) : t("Not known")}</dd></div>
          <div><dt>{q.neededOn ? t("Needed") : t("Estimator")}</dt><dd>{q.neededOn ? day(q.neededOn) : <bdi>{data.estimator ?? t("Nobody yet")}</bdi>}</dd></div>
        </dl>
        {q.brief && <p className="mt-4 whitespace-pre-wrap rounded-xl bg-neutral-100 p-3"><span className="font-medium">{t("Brief:")} </span><bdi>{q.brief}</bdi></p>}
        {lead.notes && lead.notes !== q.brief && <p className="mt-2 whitespace-pre-wrap rounded-xl bg-neutral-100 p-3"><span className="font-medium">{t("From the lead:")} </span><bdi>{lead.notes}</bdi></p>}
      </Card>

      {q.reason && editing && <div className="mb-6"><Alert kind="error">{t("To change: {what}", { what: q.reason })}</Alert></div>}
      {q.status === "review" && (
        <Card className="mb-6 border-amber-200">
          <h2 className="text-lg font-semibold tracking-tight">{worstMargin(q, lines, ctx.studio.minMarginPct) >= ctx.studio.minMarginPct ? t("Waiting for the owner") : t(worstMargin(q, lines, ctx.studio.minMarginPct) < (totals.marginPct ?? 0) ? "{n}% margin with only the cheap extras, below your {m}% minimum" : "{n}% margin, below your {m}% minimum", { n: worstMargin(q, lines, ctx.studio.minMarginPct), m: ctx.studio.minMarginPct })}</h2>
          {q.ownerSays && <p className="mt-1 text-neutral-600">{t("At {sum} before VAT, the owner has to say yes before it goes out.", { sum: moneyShort(totals.netFils) })}</p>}
          {can(ctx.role, "approve_spend") && (boss || !q.ownerSays) ? (
            <ActionForm action={reviewQuote} hidden={{ id: q.id }} className="mt-4" buttons={[{ label: "Approve", intent: "approve" }, { label: "Send back", intent: "return" }]}>
              <Field label={t("What to change")} hint={t("Needed if you send it back.")}><Input name="reason" dir="auto" /></Field>
            </ActionForm>
          ) : (
            <p className="mt-2 text-neutral-600">{t(q.ownerSays ? "The owner has been asked." : "A manager has been asked to approve it.")}</p>
          )}
        </Card>
      )}
      {q.status === "ready" && (
        <Card className="mb-6 bg-neutral-900 text-white">
          <h2 className="text-2xl font-semibold tracking-tight">{t("Ready for the client.")}</h2>
          <p className="mt-1 text-neutral-300">{data.owner ? t("{who} can send it now.", { who: data.owner }) : t("Sales can send it now.")} {t("Sending opens the client's private link and books a follow-up.")}</p>
          {sells && (
            <div className="mt-5 [&_button]:bg-white [&_button]:text-neutral-900 [&_button]:hover:bg-neutral-200">
              <ActionForm action={sendQuote} hidden={{ id: q.id }} buttons={[{ label: "Open the client's link" }]} />
            </div>
          )}
        </Card>
      )}
      {q.status === "sent" && (
        <Card className="mb-6">
          <h2 className="text-lg font-semibold tracking-tight">{q.viewedAt ? t("The client opened it {when}", { when: ago(q.viewedAt) }) : t("Send this link to the client")}</h2>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            <CopyLink path={`/quote/${q.token}`} label={t("Copy link")} />
            {phone && <CopyLink path={`/quote/${q.token}`} share={`https://wa.me/${phone}?text=${message}`} label={t("Send on WhatsApp")} />}
            {client.email && <CopyLink path={`/quote/${q.token}`} share={`mailto:${client.email}?subject=${encodeURIComponent(`Quotation ${q.number}`)}&body=${message}`} label={t("Send by email")} />}
            <Link className={linkClass} href={`/quote/${q.token}`}>{t("Preview")}</Link>
          </div>
        </Card>
      )}
      {q.status === "accepted" && <div className="mb-6"><Alert kind="ok">{t("Accepted by {who} {when}.", { who: q.decidedBy ?? "", when: ago(q.decidedAt!) })} <Link className="underline" href={`/projects/${lead.id}`}>{t("Open the job")}</Link></Alert></div>}
      {q.status === "declined" && <div className="mb-6"><Alert kind="error">{t("Declined by {who}", { who: q.decidedBy ?? "" })}{q.reason && <>: <bdi>{t(q.reason)}</bdi></>}</Alert></div>}
      {q.status === "superseded" && <div className="mb-6"><Alert kind="error">{t("A newer version replaced this one.")}</Alert></div>}

      {check && <BeforeItGoes id={q.id} check={check} editing={editing} speaks={speaks} />}
      {editing && q.draft && <DraftCard draft={q.draft} raw={q.status === "requested"} speaks={speaks} />}
      {editing && lead.scope !== "design_only" && (
        <Link href={`/quotes/${q.id}/list`} className="lift mb-6 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 rounded-2xl border border-black/5 bg-white p-6 shadow-card">
          <span className="min-w-0 flex-1 basis-72">
            <span className="block text-lg font-semibold tracking-tight">{q.boq ? t("Change the list of works") : t("Fill in the whole list of works")}</span>
            <span className="mt-1 block text-neutral-600">{q.boq ? t("New sizes or counts? The quantities and the price follow.") : t("Approvals, partitions, floors, ceilings, power, AC and fire systems, worked out from the size and priced with your own rates.")}</span>
          </span>
          <span className="font-medium">{q.boq ? t("Open the list") : t("Start the list")} {speaks.lang === "ar" ? "←" : "→"}</span>
        </Link>
      )}
      {editing && !lines.length && (
        <Card className="mb-6 flex flex-wrap items-center justify-between gap-x-8 gap-y-4 p-6">
          <div className="min-w-0 flex-1 basis-72">
            <h2 className="text-lg font-semibold tracking-tight">{t("Start with a draft")}</h2>
            <p className="mt-1 text-neutral-600">{t("Fitwise reads the brief, the size and the survey, and fills in lines from your catalogue, your past jobs and your last orders. You check them.")}</p>
          </div>
          <ActionForm action={makeDraft} hidden={{ id: q.id }} buttons={[{ label: "Make the draft" }]} />
        </Card>
      )}
      {editing ? (
        <QuoteEditor
          key={`${q.draft?.at ?? "own"}${typeof swap === "string" ? swap : ""}`}
          id={q.id}
          seen={q.updatedAt.toISOString()}
          ownerFils={ctx.role === "owner" || levels?.ownerQuoteAed == null ? null : levels.ownerQuoteAed * 100}
          vatPct={q.vatPct}
          minMarginPct={ctx.studio.minMarginPct}
          level={level}
          today={today()}
          risk={suggestRisk(survey && { answers: survey.answers, done: !!survey.doneAt })}
          head={{ discountPct: q.discountPct, offFils: q.offFils, riskPct: q.riskPct, lang: q.lang, weeks: q.weeks, intro: q.intro ?? "", exclusions: q.exclusions ?? "", validUntil: q.validUntil ?? "", paymentTerms: q.paymentTerms ?? "", notes: q.notes ?? "" }}
          lines={lines.map((l) => ({
            key: l.id, boqKey: l.boqKey, picture: l.picture, productId: l.productId, room: l.room ?? "", name: l.name, spec: l.spec ?? "", trade: l.trade, labour: l.labour, optional: l.optional,
            unit: l.unit, quantity: String(l.quantity), cost: String(l.costFils / 100), price: String(l.priceFils / 100),
          }))}
        />
      ) : (
        <Card className="p-5 text-sm">
          {lines.length === 0 && <p className="py-6 text-center text-neutral-600">{data.estimator ? t("{who} is pricing this. You'll be told when it's ready.", { who: data.estimator }) : t("The estimator is pricing this. You'll be told when it's ready.")}</p>}
          {byRoom(lines).map(({ room, rows }) => (
            <section key={room} className="mb-5">
              {room && <h2 className="mb-1 font-semibold"><bdi>{t(room)}</bdi></h2>}
              <ul className="divide-y divide-neutral-100">
                {rows.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-4 py-2.5">
                    <LinePic p={l.picture} />
                    <span className="min-w-0 flex-1"><bdi>{l.name}</bdi> {l.optional && <Tag tone={l.chosen ? "solid" : undefined}>{l.chosen ? t("Added by the client") : t("Optional")}</Tag>}<span className="block text-xs text-neutral-600">{t(costs ? "{q} at {rate}, cost {cost}" : "{q} at {rate}", { q: qty(l.quantity, l.unit), rate: money(l.priceFils), cost: money(l.costFils) })}</span></span>
                    <span className="shrink-0 font-medium tabular-nums">{money(lineTotal(l.quantity, l.priceFils))}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {lines.length > 0 && (
            <dl className="ms-auto max-w-xs space-y-1 border-t border-neutral-200 pt-3 tabular-nums [&>div]:flex [&>div]:justify-between">
              {totals.discountFils > 0 && <div><dt>{q.offFils ? t("Discount") : t("Discount {n}%", { n: q.discountPct })}</dt><dd><bdi dir="ltr">−{money(totals.discountFils)}</bdi></dd></div>}
              <div><dt>{t("VAT {n}%", { n: q.vatPct })}</dt><dd>{money(totals.vatFils)}</dd></div>
              <div className="font-semibold"><dt>{t("Total")}</dt><dd>{money(totals.totalFils)}</dd></div>
              {costs && totals.riskFils > 0 && <div className="text-neutral-600"><dt>{t("Risk allowance {n}%", { n: q.riskPct })}</dt><dd>{money(totals.riskFils)}</dd></div>}
              {costs && <div className="text-neutral-600"><dt>{t("Margin")}</dt><dd><bdi dir="ltr">{totals.marginPct}%</bdi></dd></div>}
            </dl>
          )}
        </Card>
      )}
      <Talk id={q.id} rows={talk.map((m) => ({ ...m, margin: costs && m.offerFils ? marginAt(m.offerFils) : null }))} open={q.status === "sent"} writes={sells || price} manager={can(ctx.role, "approve_spend")} minPct={ctx.studio.minMarginPct} nowFils={totals.netFils} speaks={speaks} />
      {asks && ideas.length > 0 && (
        <div className="mt-6"><Section title={t("Goes well with this")}>
          <p className="px-5 pt-4 text-sm text-neutral-600">{speaks.lang === "ar" ? t("{kind}, price level first: {level}. One tap asks the estimator to add them.", { kind: t(segmentInfo(segment).label), level: levelIn(t, level) }) : <>{segmentInfo(segment).label}, {LEVEL_LABEL[level].toLowerCase()} prices first. One tap asks {data.estimator ?? "the estimator"} to add them.</>}</p>
          <ul className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
            {ideas.map((s) => {
              const p = s.picks[0];
              return (
                <li key={`${s.room}${p.id}`} className="flex flex-col overflow-hidden rounded-2xl border border-black/5 bg-white shadow-card">
                  <Picture p={{ name: p.name, imageUrl: p.image, shape: p.shape, widthMm: p.w, depthMm: p.d, heightMm: p.h }} className="h-32" />
                  <div className="flex flex-1 flex-col p-4 text-sm">
                    <p className="font-medium leading-snug"><bdi>{p.name}</bdi></p>
                    <p className="mt-1 flex-1 text-xs text-neutral-600">{t(s.room ? "With: {what} in {room}" : "With: {what}", { what: s.because.split(",")[0], room: t(s.room) })}</p>
                    <p className="my-3 font-semibold tabular-nums">{s.quantity} × {moneyShort(p.priceFils)}</p>
                    <ActionForm action={askForProduct} hidden={{ id: q.id, productId: p.id, quantity: String(s.quantity), room: s.room }} buttons={[{ label: "Ask for this", variant: "secondary" }]} />
                  </div>
                </li>
              );
            })}
          </ul>
        </Section></div>
      )}
      {rooms.length > 0 && <DesignIdeas rooms={rooms} segment={segment} leadId={lead.id} budgetAed={lead.budgetMaxAed} sized={lead.areaSqft ? lead.areaSqft * 0.0929 : null} tongue={speaks} />}
      {(asks || editing) && <p className="mt-6 text-sm"><Link className={linkClass} href={`/experience/services?quote=${q.id}`}>{t("Services, A to Z")}</Link></p>}
      {(sells || price) && ["ready", "sent", "declined"].includes(q.status) && (
        <details className="mt-6 rounded-2xl border border-black/5 bg-white p-5 shadow-card">
          <summary className="font-medium">{t("Change something")}</summary>
          <ActionForm action={reviseQuote} hidden={{ id: q.id }} className="mt-4" buttons={[{ label: "Start a new version", variant: "secondary" }]}>
            <p className="text-sm text-neutral-600">{t("This copies everything into version {n}. Anyone who opens the old link is shown the way to the new one.", { n: versions[0].version + 1 })}</p>
          </ActionForm>
        </details>
      )}
    </div>
  );
}
