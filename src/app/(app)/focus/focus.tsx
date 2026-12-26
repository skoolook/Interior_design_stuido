"use client";

import Image from "next/image";
import living from "@/scenes/day.webp";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { finishTask, logCall, putTaskOff, turnDown } from "@/app/actions/day";
import type { FormState } from "@/app/actions/auth";
import type { FocusCard } from "@/lib/day";
import type { Task } from "@/lib/today";
import { useSay } from "@/components/say";
import { Alert, Button, cx } from "@/components/ui";
import { NO_SIGNAL, lostSignal } from "@/components/use-saving";
import { ICON, Icon } from "../dashboard/today";

type Card = FocusCard & { wa: string | null };
const KIND: Record<Task["kind"], [name: string, tile: string, open: string]> = {
  call: ["Call", "tile-clay", "Open the lead"], chase: ["Chase", "tile-slate", "Open the order"], receive: ["Delivery", "tile-walnut", "Check it in"], approve: ["Your decision", "tile-ink", "Look and decide"],
  send: ["Send", "tile-slate", "Open the order"], review: ["Check", "tile-slate", "Open the bill"], price: ["Price", "tile-clay", "Start pricing"], deliver: ["Send", "tile-clay", "Open the quotation"],
  todo: ["Task", "tile-sage", "Open it"], unblock: ["Site", "tile-walnut", "Open the job"], invoice: ["Money in", "tile-sage", "Open the payments"], collect: ["Money in", "tile-sage", "Open the payments"],
  fix: ["Approvals", "tile-sage", "Open the papers"], assign: ["New lead", "tile-clay", "Choose someone"], pay: ["Money out", "tile-slate", "Open the bill"],
};
const AGAIN: [string, string][] = [["1", "Tomorrow"], ["3", "In 3 days"], ["7", "Next week"], ["30", "In a month"], ["", "No need"]];

/** The day, one thing at a time: nothing else on the screen until it is dealt with. */
export function Focus({ cards: first }: { cards: Card[] }) {
  const t = useSay();
  // The list as it was at the start. Finishing one must not shuffle the rest under the reader's hand.
  const [cards] = useState(first);
  // Coming back from a page goes on where one left, not at the start.
  const from = useSearchParams().get("at");
  const [at, setAt] = useState(() => Math.max(0, first.findIndex((c) => c.key === from)));
  const [done, setDone] = useState<string[]>([]);
  const [talk, setTalk] = useState<null | "yes" | "no">(null);
  const [error, setError] = useState<string>();
  const [pending, begin] = useTransition();
  const title = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const card = cards[at];

  useEffect(() => {
    if (!moved.current) return;
    title.current?.focus();
    window.history.replaceState(null, "", cards[at] ? `/focus?at=${encodeURIComponent(cards[at].key)}` : "/focus");
  }, [at, cards]);

  function go(to: number) {
    moved.current = true;
    setTalk(null);
    setError(undefined);
    setAt(to);
  }
  function send(action: (s: FormState, fd: FormData) => Promise<FormState>, fields: Record<string, string>, finished = true) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    begin(async () => {
      let r: FormState;
      try { r = await action(undefined, fd); } catch (e) {
        if (!lostSignal(e)) throw e;
        r = { error: NO_SIGNAL };
      }
      if (r?.error) return setError(r.error);
      if (finished) setDone((d) => [...d, card.key]);
      go(at + 1);
    });
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6 flex items-center gap-4">
        <Link href="/dashboard" className="press rounded-full bg-neutral-200/70 px-4 py-2 text-sm font-medium text-neutral-800 hover:bg-neutral-300/70">{t("Close")}</Link>
        {cards.length > 0 && (
          <div role="progressbar" aria-label={t("Through your list")} aria-valuemin={0} aria-valuemax={cards.length} aria-valuenow={Math.min(at, cards.length)} className="flex h-1.5 flex-1 gap-1">
            {cards.length <= 24 ? cards.map((c, n) => <span key={c.key} className={cx("flex-1 rounded-full transition-colors duration-500", done.includes(c.key) ? "bg-neutral-900" : n < at ? "bg-neutral-400" : "bg-neutral-300/70")} />)
              : <span className="w-full overflow-hidden rounded-full bg-neutral-300/70"><span className="block h-full rounded-full bg-neutral-900 transition-[width] duration-500" style={{ width: `${(at / cards.length) * 100}%` }} /></span>}
          </div>
        )}
        <span className="text-sm tabular-nums text-neutral-600">{t("{n} of {all}", { n: Math.min(at + 1, cards.length), all: cards.length })}</span>
      </div>

      {!card ? <Finished done={done.length} skipped={cards.length - done.length} heading={title} again={() => go(0)} any={cards.length > 0} /> : (
        <div className="relative">
          {cards.length - at > 2 && <div aria-hidden className="absolute inset-x-8 -bottom-5 top-10 rounded-[2rem] border border-black/5 bg-white opacity-50 shadow-card" />}
          {cards.length - at > 1 && <div aria-hidden className="absolute inset-x-4 -bottom-2.5 top-6 rounded-[2rem] border border-black/5 bg-white opacity-80 shadow-card" />}
          <article key={card.key} className="deal relative rounded-[2rem] border border-black/5 bg-white p-6 shadow-card sm:p-9">
            <div className="flex items-center gap-3">
              <span className={cx("tile grid h-14 w-14 place-items-center rounded-2xl text-[#fff]", KIND[card.kind][1])}><Icon d={ICON[card.kind]} className="h-7 w-7" /></span>
              <p className="font-medium text-neutral-700">{t(KIND[card.kind][0])}</p>
              {card.late && <span className="ms-auto rounded-full bg-red-100 px-3 py-1 text-xs font-medium text-red-800">{t("Late")}</span>}
            </div>
            <h1 ref={title} tabIndex={-1} className="mt-6 text-balance text-3xl font-semibold leading-[1.08] tracking-[-0.03em] outline-none sm:text-[2.75rem]"><bdi>{card.title}</bdi></h1>
            {card.detail && <p className="mt-3 text-lg text-neutral-600"><bdi>{card.detail}</bdi></p>}
            {card.last && (
              <figure className="mt-6 rounded-2xl bg-neutral-100 p-4">
                <figcaption className="text-sm text-neutral-600">{t("Last time, {day}", { day: card.last.on })}</figcaption>
                <blockquote className="mt-1 whitespace-pre-line"><bdi>{card.last.body}</bdi></blockquote>
              </figure>
            )}

            {talk ? (
              <form key={talk} className="mt-7 space-y-5" onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                send(logCall, { leadId: card.leadId!, taskId: card.taskId ?? "", talked: talk === "yes" ? "1" : "", note: String(fd.get("note") ?? ""), again: String(fd.get("again") ?? "") });
              }}>
                {talk === "yes" && (
                  <label className="block space-y-1.5"><span className="font-medium">{t("What did they say?")}</span>
                    <textarea name="note" rows={3} maxLength={2000} autoFocus className="block w-full rounded-2xl border border-neutral-300 bg-white px-4 py-3 text-neutral-900" />
                  </label>
                )}
                <fieldset>
                  <legend className="mb-2 font-medium">{talk === "yes" ? t("Talk again?") : t("Try again?")}</legend>
                  <div className="flex flex-wrap gap-2">
                    {AGAIN.map(([v, label]) => (
                      <label key={label} className="press relative cursor-pointer rounded-full border border-neutral-300 px-4 py-2.5 text-sm font-medium has-checked:border-neutral-900 has-checked:bg-neutral-900 has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-neutral-500 has-focus-visible:ring-offset-2">
                        <input type="radio" name="again" value={v} defaultChecked={talk === "yes" ? v === "3" : v === "1"} className="absolute inset-0 cursor-pointer opacity-0" />{t(label)}
                      </label>
                    ))}
                  </div>
                </fieldset>
                {error && <Alert kind="error">{t(error)}</Alert>}
                <div className="flex flex-wrap gap-2"><Big type="submit" disabled={pending}>{pending ? t("Saving…") : t("Save and next")}</Big><Button type="button" variant="ghost" onClick={() => setTalk(null)}>{t("Back")}</Button></div>
              </form>
            ) : (
              <div className="mt-8 space-y-5">
                {error && <Alert kind="error">{t(error)}</Alert>}
                {card.phone && (
                  <div className="flex flex-wrap gap-2">
                    <a href={`tel:${card.phone.replace(/[^+\d]/g, "")}`} className="press inline-flex items-center gap-2 rounded-full bg-neutral-900 px-7 py-3.5 font-medium text-white hover:bg-neutral-700"><Icon d={ICON.call} />{t("Call {number}", { number: card.phone })}</a>
                    {card.wa && <a href={`https://wa.me/${card.wa}`} target="_blank" rel="noopener noreferrer" className="press inline-flex items-center rounded-full border border-neutral-300 bg-white px-6 py-3.5 font-medium hover:bg-neutral-50">WhatsApp</a>}
                  </div>
                )}
                {card.talk ? (
                  <div><p className="mb-2 text-sm text-neutral-600">{t("After the call")}</p><div className="flex flex-wrap gap-2"><Button variant="secondary" className="px-6 py-3" onClick={() => setTalk("yes")}>{t("We talked")}</Button><Button variant="secondary" className="px-6 py-3" onClick={() => setTalk("no")}>{t("No answer")}</Button></div></div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {card.href !== "/tasks" && <Link href={card.href} className={cx("press inline-flex rounded-full px-7 py-3.5 font-medium", card.taskId ? "border border-neutral-300 bg-white hover:bg-neutral-50" : "bg-neutral-900 text-white hover:bg-neutral-700")}>{t(KIND[card.kind][2])}</Link>}
                    {card.taskId && <Big disabled={pending} onClick={() => send(finishTask, { taskId: card.taskId! })}>{t("Done")}</Big>}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-x-1 gap-y-2 border-t border-neutral-200 pt-4 text-sm">
                  {card.taskId && <><Button variant="ghost" className="px-3" disabled={pending} onClick={() => send(putTaskOff, { taskId: card.taskId!, days: "1" }, false)}>{t("Move to tomorrow")}</Button><Button variant="ghost" className="px-3" disabled={pending} onClick={() => send(putTaskOff, { taskId: card.taskId!, days: "7" }, false)}>{t("Next week")}</Button></>}
                  {card.made && card.taskId && <Button variant="ghost" className="px-3" disabled={pending} onClick={() => send(turnDown, { taskId: card.taskId! }, false)}>{t("Not needed")}</Button>}
                  {card.talk && card.href !== "/tasks" && <Link href={card.href} className="rounded-full px-3 py-2 font-medium text-neutral-600 hover:bg-neutral-100">{card.leadId && card.href.startsWith("/leads") ? t("Open the lead") : t(KIND[card.kind][2])}</Link>}
                  <Button variant="ghost" className="ms-auto px-3" onClick={() => go(at + 1)}>{t("Skip for now")}</Button>
                </div>
              </div>
            )}
          </article>
          {at > 0 && <button type="button" onClick={() => go(at - 1)} className="relative mt-9 rounded-full px-3 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-200/60">{t("Back to the one before")}</button>}
        </div>
      )}
    </div>
  );
}

const Big = (props: React.ComponentProps<typeof Button>) => <Button {...props} className="px-7 py-3.5 text-base" />;

function Finished({ done, skipped, heading, again, any }: { done: number; skipped: number; heading: React.RefObject<HTMLHeadingElement | null>; again: () => void; any: boolean }) {
  const t = useSay();
  return (
    <div className="deal overflow-hidden rounded-[2rem] border border-black/5 bg-white text-center shadow-card">
      <Image src={living} alt="" unoptimized placeholder="blur" className="scene-still h-64 w-full object-cover" />
      <div className="p-8 sm:p-10">
        <h1 ref={heading} tabIndex={-1} className="text-4xl font-semibold tracking-[-0.03em] outline-none">{!any ? t("Nothing waits for you.") : skipped ? t("That was the list.") : t("All done. Sit down for a minute.")}</h1>
        <p className="mt-3 text-lg text-neutral-600">{!any ? t("New work shows up here by itself.") : skipped > 0 ? t("{n} done, {m} for later.", { n: done, m: skipped }) : t("{n} done.", { n: done })}</p>
        <div className="mt-7 flex flex-wrap justify-center gap-2"><Link href="/dashboard" className="press rounded-full bg-neutral-900 px-7 py-3.5 font-medium text-white hover:bg-neutral-700">{t("Back to my day")}</Link>{skipped > 0 && <Button variant="secondary" className="px-6 py-3.5" onClick={again}>{t("Go through it again")}</Button>}</div>
      </div>
    </div>
  );
}
