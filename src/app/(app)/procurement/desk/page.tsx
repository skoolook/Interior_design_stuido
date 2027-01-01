import type { Metadata } from "next";
import Link from "next/link";
import { PROGRESS_LABEL, PROGRESS_STEPS, today } from "@/lib/procurement";
import { procurementContext } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { desk, followUp } from "@/lib/supply-service";
import { isPlain } from "@/lib/supply-words";
import { tongue } from "@/lib/tongue";
import { PageHeader } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Empty, Section, Stat, linkClass } from "../parts";
import { AnswerCard, CallCard, MoveCard, PasteReply, SendCard } from "./say-card";
import { Risks, SafetyTag, Track } from "./track";
import { longer } from "@/components/long";

export const metadata: Metadata = { title: "Supplier desk" };

const ABOUT = { price: "Ask for a price", better: "Ask for a better offer", confirm: "Send the order and get it confirmed", advance: "Get the bill for the advance", halfway: "Ask how far it is", ready: "Ask if it is ready", driver: "Get the driver's details", tomorrow: "Check the day before", late: "It is late", pickup: "Agree the pickup", place: "Send the place", own: "Your question", ask: "Ask about products a client is choosing", papers: "Ask for approval papers", list: "Check their product list" } as const;

export default async function DeskPage({ searchParams }: PageProps<"/procurement/desk">) {
  const { ctx, studioId } = await procurementContext("manage_procurement");
  const speaks = await tongue(), { t, day, ago, around, list } = speaks;
  // Always today's questions, also when nothing has run since the morning.
  await followUp(studioId);
  const d = await desk(studioId, "", speaks);
  const cut = longer(await searchParams, t), text = (x: (typeof d.toSend)[number]) => [x.supplier, x.person, x.words.number, x.job].join(" "), box = "py-4";
  const replies = cut("answers", d.replies, { step: 12, box, text: (r) => [r.supplier, r.person, r.number, r.r.text].join(" ") }), calls = cut("calls", d.toCall, { step: 12, box, text }), sends = cut("send", d.toSend, { step: 20, box, text });
  const orders = cut("orders", d.orders, { step: 20, id: (o) => o.id, text: (o) => [o.number, o.supplier, o.job].join(" ") }), waits = cut("waiting", d.waiting, { text }), gaps = cut("gaps", d.gaps);
  const D = today(), count = (s: string) => d.orders.filter((o) => o.safety === s).length;
  const steps = PROGRESS_STEPS.map((p): [string, string] => [p, t(PROGRESS_LABEL[p])]);
  const head = (x: (typeof d.toSend)[number]) => (
    <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
      <div><h3 className="font-semibold">{t(ABOUT[x.m.kind])}</h3><p className="text-sm text-neutral-600"><bdi>{x.supplier}</bdi>{x.person && <>{t(", ")}<bdi>{x.person}</bdi></>}{t(", ")}<Link className={linkClass} href={x.href}>{x.words.number ? <bdi>{x.words.number}</bdi> : t("Supplier")}</Link>{x.job && <>{t(", ")}<bdi>{x.job}</bdi></>}</p></div>
      {x.m.state !== "ready" ? <Tag tone="red">{t("Not sent")}</Tag> : x.words.n > 0 && <Tag tone="amber">{t("Asked {n} times", { n: x.words.n })}</Tag>}
    </div>
  );
  const card = "rounded-3xl border border-black/5 bg-white p-5 shadow-card";
  return (
    <div {...around}>
      <PageHeader title={t("Supplier desk")} description={t("Every order is followed until it is on site. Fitwise writes to the suppliers, and shows you what could go wrong while there is time.")} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("At risk")} value={String(count("risk"))} hint={t("of {n} open orders", { n: d.orders.length })} alert={count("risk") > 0} />
        <Stat label={t("Keep an eye on it")} value={String(count("watch"))} />
        <Stat label={t("Messages to send")} value={String(d.toSend.length)} />
        <Stat label={t("Calls to make")} value={String(d.toCall.length)} />
      </div>
      {!d.on && <p className="mb-6 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">{t("Following orders is switched off under Automations, so no messages are written.")}</p>}

      {d.replies.length > 0 && (
        <section id="answers" className="mb-8">
          <h2 className="mb-3 text-xl font-semibold tracking-tight">{t("They answered")}</h2>
          {replies.find}
          <ul className="grid items-start gap-4 lg:grid-cols-2">
            {replies.rows.map(({ r, person, supplier, number, status, rfqId, read, prices, matters }) => {
              const order = !!r.poId && (status === "sent" || status === "acknowledged");
              const about = r.poId ? `po:${r.poId}` : r.quoteId ? `quote:${r.quoteId}` : "";
              return (
                <li key={r.id} className={card}>
                  <h3 className="font-semibold"><bdi>{supplier}</bdi>{person && <>{t(", ")}<bdi>{person}</bdi></>}</h3>
                  <p className="text-sm text-neutral-600">{r.poId ? <Link className={linkClass} href={`/procurement/orders/${r.poId}`}>{number}</Link> : rfqId ? <Link className={linkClass} href={`/procurement/rfqs/${rfqId}`}>{t("The request for prices")}</Link> : null}{(r.poId || rfqId) && t(", ")}{ago(r.createdAt)}</p>
                  <p dir="auto" className="mt-3 whitespace-pre-wrap break-words rounded-2xl bg-neutral-100 p-4 text-sm">{r.text}</p>
                  {r.fileName && <p className="mt-3 text-sm"><a className={linkClass} href={`/procurement/replies/${r.id}`} target="_blank" rel="noreferrer">{t("Open the file they sent")}</a></p>}
                  {prices && r.quoteId && (
                    <div className="mt-3 text-sm">
                      <p>{prices.open === prices.of ? t("No price could be read from this.") : t("{n} of {m} prices read", { n: prices.of - prices.open, m: prices.of })}</p>
                      <Link className="press mt-3 inline-flex min-h-11 items-center rounded-full bg-neutral-900 px-5 text-sm font-medium text-white" href={`/procurement/quotes/${r.quoteId}?reply=${r.id}`}>{t("Check and save the quotation")}</Link>
                    </div>
                  )}
                  {(order ? !isPlain(read) : !!prices && (read.no || read.asks)) && <p className="mt-3 text-sm font-medium text-amber-800">{t(read.asks ? "They ask something. Answer them, then fill this in." : read.no ? "This sounds like a problem. Read it before you go on." : "Fitwise isn't sure what this means.")}</p>}
                  <AnswerCard id={r.id} order={order} day={read.day && read.day >= D ? read.day : ""} progress={read.progress ?? ""} min={D} steps={steps} />
                  {matters.length > (about ? 1 : 0) && <details className="mt-3 text-sm"><summary className="py-1">{t("It is about something else")}</summary><MoveCard id={r.id} about={matters.some((m) => m.key === about) ? about : ""} options={matters.map((m) => [m.key, m.label])} /></details>}
                </li>
              );
            })}
          </ul>
          {replies.more}
        </section>
      )}

      {d.toCall.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-1 text-xl font-semibold tracking-tight">{t("Call them")}</h2>
          <p className="mb-3 text-sm text-neutral-600">{t("They didn't answer two messages.")}</p>
          {calls.find}
          <ul className="grid items-start gap-4 lg:grid-cols-2">{calls.rows.map((x) => <li key={x.m.id} className={card}>{head(x)}<CallCard id={x.m.id} phone={x.phone} core={x.core} order={!!x.m.poId} min={D} /></li>)}</ul>
          {calls.more}
        </section>
      )}

      <section className="mb-8">
        <h2 className="mb-3 text-xl font-semibold tracking-tight">{t("Say this today")}</h2>
        {sends.find}
        {d.toSend.length ? (
          <ul className="grid items-start gap-4 lg:grid-cols-2">{sends.rows.map((x) => <li key={x.m.id} className={card}>{head(x)}{x.m.note && <p className="mb-3 text-sm font-medium text-red-700">{t(x.m.note)}</p>}<SendCard id={x.m.id} phone={x.phone} text={x.text} path={x.path} /></li>)}</ul>
        ) : <p className={`${card} text-sm text-neutral-600`}>{t("Nothing to say today. The next message shows up here when it is time.")}</p>}
        {sends.more}
      </section>

      <Section title={t("Orders on their way")} aside={<span className="text-sm text-neutral-600">{t("The most urgent first")}</span>}>
        {orders.find}
        {d.orders.length ? (
          <ul className="divide-y divide-neutral-200">
            {orders.rows.map((o) => (
              <li key={o.id} id={o.id} className="scroll-mt-24 p-5 sm:p-6">
                <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                  <div><h3 className="font-semibold"><Link className={linkClass} href={`/procurement/orders/${o.id}`}>{o.number}</Link> <bdi>{o.supplier}</bdi></h3><p className="text-sm text-neutral-600">{list([o.job, o.due && t("Due on {day}", { day: day(o.due) }), o.neededOn && t("needed on {day}", { day: day(o.neededOn) })])}</p></div>
                  <SafetyTag safety={o.safety} t={t} />
                </div>
                <Track steps={o.steps} speaks={speaks} />
                <Risks risks={o.risks} />
                {o.others.length > 0 && <p className="mt-3 text-sm">{t("If they let you down: {names}", { names: o.others.join(", ") })}</p>}
              </li>
            ))}
          </ul>
        ) : <Empty>{t("No orders are with suppliers right now.")}</Empty>}
        {orders.more}
      </Section>

      {d.waiting.length > 0 && (
        <Section title={t("Waiting for an answer")} aside={<span className="text-sm text-neutral-600">{t("They answer on their link. If they write to you instead, paste it here.")}</span>}>
          {waits.find}
          <ul className="divide-y divide-neutral-200">
            {waits.rows.map((x) => (
              <li key={x.m.id} className="px-5 py-3 text-sm">
                <details>
                  <summary className="gap-4 py-1"><span><span className="font-medium"><bdi>{x.supplier}</bdi>{t(", ")}{x.person && <><bdi>{x.person}</bdi>{t(", ")}</>}<bdi>{x.words.number}</bdi></span><span className="block text-neutral-600">{t(ABOUT[x.m.kind])}{t(", ")}{ago(x.m.sentAt!)}{x.m.readAt ? `${t(", ")}${t("read")}` : ""}{x.m.note ? `${t(", ")}${t(x.m.note)}` : ""}</span></span></summary>
                  <div className="py-3"><PasteReply id={x.m.id} /></div>
                </details>
              </li>
            ))}
          </ul>
          {waits.more}
        </Section>
      )}

      {d.gaps.length > 0 && (
        <Section title={t("Before you can order")}>
          <ul className="divide-y divide-neutral-200">
            {gaps.rows.map((g) => (
              <li key={g.key} className="flex gap-3 px-5 py-4 text-sm">
                <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${g.high ? "bg-red-700" : "bg-amber-500"}`} />
                <span><Link className={linkClass} href={g.href}>{g.say}</Link><span className="block text-neutral-600">{g.act}</span></span>
              </li>
            ))}
          </ul>
          {gaps.more}
        </Section>
      )}

      <Section title={t("Sending by itself")}>
        <div className="space-y-3 p-5 text-sm">
          <p>{t(d.connected && d.sends ? "Fitwise sends the messages itself, from 8 am to 6 pm, to suppliers who agreed." : "You send each message with one tap. Fitwise can send them itself once this is done:")}</p>
          <ul className="space-y-2">
            {([[d.connected, t("A WhatsApp business number is connected")], [d.sends, t("Sending is switched on under Automations")], [d.agreed > 0, t("{n} of {m} suppliers agreed to get messages", { n: d.agreed, m: d.suppliers })]] as const).map(([ok, say]) => (
              <li key={say} className="flex items-center gap-3"><span aria-hidden className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs ${ok ? "bg-neutral-900 text-white" : "border border-neutral-400"}`}>{ok ? "✓" : ""}</span><span>{say}<span className="sr-only">: {t(ok ? "Done" : "Not done yet")}</span></span></li>
            ))}
          </ul>
          {can(ctx.role, "manage_team") && <p><Link className={linkClass} href="/automations">{t("Automations")}</Link></p>}
        </div>
      </Section>
    </div>
  );
}
