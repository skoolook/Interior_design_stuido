"use client";

import { useEffect, useRef, useState } from "react";
import bare from "@/scenes/h1.webp";
import painted from "@/scenes/h2.webp";
import hung from "@/scenes/h3.webp";
import furnished from "@/scenes/h4.webp";
import day from "@/scenes/h5.webp";
import golden from "@/scenes/hg.webp";
import night from "@/scenes/hn.webp";
import bareS from "@/scenes/h1-s.webp";
import paintedS from "@/scenes/h2-s.webp";
import hungS from "@/scenes/h3-s.webp";
import furnishedS from "@/scenes/h4-s.webp";
import dayS from "@/scenes/h5-s.webp";
import goldenS from "@/scenes/hg-s.webp";
import nightS from "@/scenes/hn-s.webp";
import sage from "@/scenes/hs.webp";
import blue from "@/scenes/hb.webp";
import rose from "@/scenes/hr.webp";
import sageS from "@/scenes/hs-s.webp";
import blueS from "@/scenes/hb-s.webp";
import roseS from "@/scenes/hr-s.webp";
import { STEPS, TALK } from "@/lib/front";
import { useSay } from "./say";
import { cx } from "./ui";

/** One room, always from the same spot, so one picture can melt into the next. The small copy is for phones. */
type Shot = [large: typeof day, small: typeof day];
const setOf = ([l, s]: Shot) => `${s.src} ${s.width}w, ${l.src} ${l.width}w`;
const fill = "absolute inset-0 h-full w-full object-cover";

const HOURS = [
  { name: "Morning", shot: [day, dayS] as Shot, sky: "linear-gradient(#fdf0e0, #dcebf6)" },
  { name: "Sunset", shot: [golden, goldenS] as Shot, sky: "linear-gradient(#fdeedd, #ffd3ad)" },
  { name: "Night", shot: [night, nightS] as Shot, sky: "linear-gradient(#efe9fa, #c9cdec)" },
];

const SIZES = "(min-width: 80rem) 76rem, (min-width: 40rem) 100vw, 180vw";
/** Changes one picture into another. Only what is looked at is loaded, and it is shown once it is there. */
function useMelt(shots: { shot: Shot }[]) {
  const [at, setAt] = useState<number | null>(null);
  const [seen, setSeen] = useState<number[]>([]);
  const go = async (n: number) => {
    setAt(n);
    const next = new Image();
    next.sizes = SIZES;
    next.srcset = setOf(shots[n].shot);
    await next.decode().catch(() => {});
    setSeen((s) => [...s.filter((x) => x !== n), n]);
  };
  return [at, seen, go] as const;
}

/** The top of the first page. The hour can be changed, and the light on the page follows. */
export function Hours({ children }: { children: React.ReactNode }) {
  const t = useSay();
  const [at, seen, go] = useMelt(HOURS);
  return (
    <section className="hours px-4 pb-6 pt-14 text-center sm:px-6 sm:pt-20" style={at == null ? undefined : { ["--sky" as string]: HOURS[at].sky }}>
      {children}
      <div className="relative mx-auto mt-10 aspect-[4/3] max-w-[76rem] overflow-hidden rounded-[2rem] shadow-[0_40px_80px_-40px_rgb(60_30_10/0.55)] sm:mt-14 sm:aspect-[32/15] sm:rounded-[3rem]">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcSet={setOf(HOURS[2].shot)} sizes={SIZES} />
          <img src={day.src} srcSet={setOf(HOURS[0].shot)} sizes={SIZES} width={day.width} height={day.height} fetchPriority="high" alt={t("A finished living room above the city")} className={cx(fill, "hours-in")} />
        </picture>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {seen.map((n) => <img key={n} src={HOURS[n].shot[0].src} srcSet={setOf(HOURS[n].shot)} sizes={SIZES} alt="" className={cx(fill, "melt")} />)}
      </div>
      <div role="group" aria-label={t("Time of day")} className="mx-auto mt-6 flex w-fit gap-1 rounded-full bg-neutral-100 p-1 text-sm">
        {HOURS.map((h, n) => <button key={h.name} type="button" aria-pressed={at === n} onClick={() => go(n)} className={cx("press rounded-full px-5 py-2.5 font-medium", at === n ? "bg-neutral-900 text-white" : "text-neutral-700 hover:bg-neutral-200")}>{t(h.name)}</button>)}
      </div>
    </section>
  );
}

const SHOTS: Shot[] = [[bare, bareS], [painted, paintedS], [hung, hungS], [furnished, furnishedS], [day, dayS]];

/** The same room gets finished while you scroll past what Fitwise does at each step. */
export function Story() {
  const t = useSay();
  const [on, setOn] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const watch = new IntersectionObserver((seen) => { for (const e of seen) if (e.isIntersecting) setOn(Number((e.target as HTMLElement).dataset.n)); }, { rootMargin: "-55% 0px -40% 0px" });
    for (const li of list.current!.children) watch.observe(li);
    return () => watch.disconnect();
  }, []);
  return (
    <div className="lg:grid lg:grid-cols-[1.6fr_1fr] lg:gap-14">
      <div className="sticky top-[4.5rem] z-[1] -mx-4 bg-white px-4 pb-3 pt-2 sm:-mx-6 sm:px-6 lg:top-0 lg:mx-0 lg:flex lg:h-screen lg:flex-col lg:justify-center lg:px-0">
        <div aria-hidden className="relative aspect-[16/10] overflow-hidden rounded-[1.75rem] bg-neutral-100 shadow-card lg:aspect-[5/4] lg:rounded-[2.5rem]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {SHOTS.map((shot, n) => <img key={n} src={shot[1].src} srcSet={setOf(shot)} sizes="(min-width: 64rem) 90rem, 160vw" loading="lazy" alt="" className={cx(fill, "transition-opacity duration-700")} style={{ opacity: n <= on ? 1 : 0 }} />)}
        </div>
        <div aria-hidden className="mt-4 flex gap-1.5">{STEPS.map((s, n) => <span key={s.name} className={cx("h-1.5 flex-1 rounded-full transition-colors duration-500", n <= on ? "bg-neutral-900" : "bg-neutral-200")} />)}</div>
      </div>
      <ol ref={list} className="pb-10 lg:pb-[20vh] lg:pt-[12vh]">
        {STEPS.map((s, n) => (
          <li key={s.name} data-n={n} className="flex min-h-[44vh] flex-col justify-center lg:min-h-[72vh]">
            <p className="font-semibold text-[var(--brand)] dark:text-[var(--brand-lit)]">{t(s.name)}</p>
            <h3 className="mt-2 text-balance text-3xl font-semibold leading-[1.08] tracking-[-0.03em] sm:text-4xl">{t(s.line)}</h3>
            <p className="mt-4 max-w-md text-pretty text-lg text-neutral-600">{t(s.text)}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** What talking to it is like, with made-up answers that say so. */
export function Talk() {
  const t = useSay();
  const [n, setN] = useState(0);
  const x = TALK[n];
  return (
    <div className="stage grid gap-8 overflow-hidden rounded-[2.5rem] p-6 sm:p-12 lg:grid-cols-2 lg:items-center lg:gap-14 lg:p-16">
      <div>
        <span aria-hidden data-state="off" className="orb orb-small block h-20 w-20 rounded-full"><span /><span /><span /></span>
        <h2 className="mt-7 text-balance text-4xl font-semibold leading-[1.04] tracking-[-0.04em] sm:text-5xl">{t("Ask. It does the rest.")}</h2>
        <p className="mt-4 max-w-md text-pretty text-lg text-neutral-800">{t("Type or talk. Fitwise knows every job, price and person in your studio, gets the work ready, and waits for your yes when it is about money.")}</p>
        <ul className="mt-7 flex flex-col items-start gap-2">{TALK.map((q, k) => <li key={q.ask}><button type="button" aria-pressed={k === n} onClick={() => setN(k)} className={cx("press rounded-full px-5 py-2.5 text-start font-medium", k === n ? "bg-neutral-900 text-white" : "bg-white text-neutral-900 hover:bg-neutral-50")}>{t(q.ask)}</button></li>)}</ul>
      </div>
      <div aria-live="polite" className="min-h-72 rounded-[2rem] bg-white p-6 shadow-card sm:p-8">
        <div key={n} className="deal">
          <p className="ms-auto w-fit max-w-[85%] rounded-3xl bg-neutral-100 px-5 py-3">{t(x.ask)}</p>
          <p className="mt-6 text-balance text-2xl font-semibold tracking-[-0.02em]">{t(x.say)}</p>
          <ul className="mt-3 divide-y divide-neutral-200">{x.rows.map((r) => <li key={r} className="py-3 text-neutral-700">{t(r)}</li>)}</ul>
          <p className="mt-4 text-sm text-neutral-600">{t("An example, not a real studio.")}</p>
        </div>
      </div>
    </div>
  );
}

const LOOKS = [
  { name: "Clay", shot: [day, dayS] as Shot, wall: "#f6ead9", sofa: "#e2683f" },
  { name: "Sage", shot: [sage, sageS] as Shot, wall: "#cfdcc6", sofa: "#5f8f5a" },
  { name: "Sea", shot: [blue, blueS] as Shot, wall: "#cfe0ee", sofa: "#1f6f96" },
  { name: "Rose", shot: [rose, roseS] as Shot, wall: "#f3cfc8", sofa: "#a8325f" },
];
/** The same room in other colours: a tap changes the wall, the chair and the cushions. */
export function Looks({ children }: { children: React.ReactNode }) {
  const t = useSay();
  const [at, seen, go] = useMelt(LOOKS);
  const look = LOOKS[at ?? 0];
  return (
    <div className="looks overflow-hidden rounded-[2.5rem]" style={{ ["--wall" as string]: look.wall }}>
      <div className="flex flex-col gap-8 p-6 pb-8 sm:p-12 lg:flex-row lg:items-end lg:justify-between">
        {children}
        <div role="group" aria-label={t("Change the colours")} className="flex shrink-0 gap-2 sm:gap-3">
          {LOOKS.map((l, n) => (
            <button key={l.name} type="button" aria-pressed={n === (at ?? 0)} onClick={() => go(n)} className="press flex w-16 flex-col items-center gap-2 text-sm font-medium">
              <span aria-hidden className={cx("h-14 w-14 rounded-full border-[3px] border-[#fff]", n === (at ?? 0) ? "outline-2 outline-[var(--brand)] dark:outline-[var(--brand-lit)]" : "")} style={{ background: `linear-gradient(135deg, ${l.wall} 50%, ${l.sofa} 50%)` }} />
              {t(l.name)}
            </button>
          ))}
        </div>
      </div>
      <div className="relative aspect-[4/3] sm:aspect-[32/15]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={day.src} srcSet={setOf(LOOKS[0].shot)} sizes={SIZES} loading="lazy" alt={t("A living room in these colours: {name}", { name: t(look.name) })} className={fill} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {seen.map((n) => <img key={n} src={LOOKS[n].shot[0].src} srcSet={setOf(LOOKS[n].shot)} sizes={SIZES} alt="" className={cx(fill, "melt")} />)}
      </div>
    </div>
  );
}
