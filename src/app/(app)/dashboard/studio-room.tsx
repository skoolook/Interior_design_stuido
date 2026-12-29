import Link from "next/link";
import day from "@/scenes/h5.webp";
import golden from "@/scenes/hg.webp";
import night from "@/scenes/hn.webp";
import dayS from "@/scenes/h5-s.webp";
import goldenS from "@/scenes/hg-s.webp";
import nightS from "@/scenes/hn-s.webp";
import type { Say } from "@/lib/say";
import { cx } from "@/components/ui";

const setOf = (l: typeof day, s: typeof day) => `${s.src} ${s.width}w, ${l.src} ${l.width}w`;
/** Where each thing stands in the picture, in percent from its left and top. */
const SPOTS = { shelf: [14.5, 53], window: [37, 26], sofa: [70, 70], table: [52, 88], art: [89, 32] } as const;
export type Pin = { on: keyof typeof SPOTS; href: string; n: number; label: string; hot?: boolean };

/** The studio's own room in the light of the hour. Things in it lead to the work they stand for. On a phone it is looked around in. */
export function StudioRoom({ hour, pins, t }: { hour: number; pins: Pin[]; t: Say }) {
  const low = hour < 8 || hour >= 16, sizes = "(min-width: 80rem) 72rem, (min-width: 40rem) 100vw, 190vw";
  return (
    <div role="region" aria-label={t("Your studio")} tabIndex={0} className="w-full overflow-x-auto [scrollbar-width:none]">
      <div dir="ltr" className="relative aspect-[32/15] w-[190%] sm:w-full">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcSet={setOf(night, nightS)} sizes={sizes} />
          <img src={(low ? golden : day).src} srcSet={low ? setOf(golden, goldenS) : setOf(day, dayS)} sizes={sizes} width={day.width} height={day.height} fetchPriority="high" alt="" className="studio-room absolute inset-0 h-full w-full object-cover" />
        </picture>
        <ul>
          {pins.map((p, n) => {
            const [x, y] = SPOTS[p.on];
            return (
              <li key={p.on} className="pin absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${300 + n * 90}ms` }}>
                <Link href={p.href} className="press flex items-center gap-2 whitespace-nowrap rounded-full bg-white py-2 pe-4 ps-2 text-sm shadow-[0_10px_24px_-8px_rgb(40_20_10/0.55)]">
                  <span dir="auto" className={cx("grid h-7 min-w-7 place-items-center rounded-full px-1.5 font-semibold tabular-nums", p.hot ? "bg-[#b91c1c] text-[#fff]" : "bg-neutral-900 text-white")}>{p.n}</span>
                  <span dir="auto" className="font-medium">{p.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
