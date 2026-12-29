import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import accounts from "@/scenes/accounts.webp";
import door from "@/scenes/leads.webp";
import truck from "@/scenes/logistics.webp";
import shelf from "@/scenes/procurement.webp";
import desk from "@/scenes/quotes.webp";
import table from "@/scenes/team.webp";
import { ARABIC } from "@/lib/arabic";
import { getCurrentUser } from "@/lib/auth";
import { demoOn } from "@/lib/demo-account";
import { FRONT } from "@/lib/front";
import { tongue } from "@/lib/tongue";
import { DemoButton } from "@/components/demo-button";
import { Hours, Looks, Story, Talk } from "@/components/hall";
import { LanguageButton, SayWith } from "@/components/say";
import { Logo } from "@/components/ui";

/** Each part of the studio is a room with its own wall colour. */
const ROOMS: { name: string; text: string; picture: StaticImageData; tone: string }[] = [
  { name: "Every lead gets a call", text: "Scored and given to the right person the moment it arrives.", picture: door, tone: "#f8dccb" },
  { name: "Quotations in minutes", text: "Prices, quantities and margin are filled in. You change what you like.", picture: desk, tone: "#f8e8bf" },
  { name: "Better prices from suppliers", text: "Last price, market price and who delivers on time, next to each other.", picture: shelf, tone: "#f9d6c4" },
  { name: "Deliveries that arrive", text: "Trucks, routes and gate passes are planned, and goods are checked in on a phone.", picture: truck, tone: "#f3e2c7" },
  { name: "Bills without surprises", text: "Double bills, wrong VAT and goods that never came are caught before you pay.", picture: accounts, tone: "#dfe9cf" },
  { name: "Everyone knows what's next", text: "Each person starts the day with their own short list. Fitwise follows up.", picture: table, tone: "#d5dff7" },
];
const FINISHES = [["oak", "Oak"], ["marble", "Marble"], ["clay", "Clay"], ["terrazzo", "Terrazzo"], ["fluted", "Walnut"], ["sage", "Tiles"], ["brass", "Brass"], ["linen", "Linen"]];

const dark = "press inline-block rounded-full bg-neutral-900 px-7 py-3.5 font-medium text-white hover:bg-neutral-700";
const big = "text-balance text-4xl font-semibold leading-[1.04] tracking-[-0.04em] sm:text-6xl";
const wrap = "mx-auto max-w-[76rem] px-4 sm:px-6";

export default async function Home() {
  if (await getCurrentUser()) redirect("/dashboard");
  const { t, lang, around } = await tongue(), arabic = lang === "ar";
  return (
    <SayWith words={arabic ? Object.fromEntries(FRONT.map((k) => [k, ARABIC[k]])) : null}>
    <div {...around} className="bg-white">
      <header className="sticky top-0 z-10 bg-white/85 backdrop-blur-xl">
        <div className={`${wrap} flex items-center justify-between py-3`}>
          <Logo />
          <nav aria-label={t("Account")} className="flex items-center gap-1 text-sm">
            <Link href="/market" className="press hidden rounded-full px-4 py-2 font-medium text-neutral-700 hover:bg-neutral-100 sm:block">{t("Marketplace")}</Link>
            <LanguageButton arabic={arabic} className="press rounded-full px-3 py-2 font-medium text-neutral-700 hover:bg-neutral-100 sm:px-4" />
            <Link href="/login" className="press whitespace-nowrap rounded-full px-4 py-2 font-medium text-neutral-700 hover:bg-neutral-100">{t("Sign in")}</Link>
            <Link href="/signup" className="press hidden whitespace-nowrap rounded-full bg-neutral-900 px-4 py-2 sm:block font-medium text-white hover:bg-neutral-700">{t("Start free")}</Link>
          </nav>
        </div>
      </header>

      <main>
        <Hours>
          <h1 className="mx-auto max-w-5xl text-balance text-[3.25rem] font-semibold leading-[0.98] tracking-[-0.05em] text-neutral-900 sm:text-8xl">{t("From bare walls to handover.")}</h1>
          <p className="mx-auto mt-6 max-w-2xl text-pretty text-lg text-neutral-700 sm:text-xl">{t("Fitwise runs the whole job for interior and fit-out studios in the UAE: leads, design, quotations, buying, site and money.")}</p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link href="/signup" className={dark}>{t("Create your studio")}</Link>
            {demoOn() ? <DemoButton className="px-7 py-3.5 text-base" /> : <Link href="/login" className="link">{t("Sign in")}</Link>}
          </div>
        </Hours>

        <section aria-labelledby="story" className={`${wrap} pt-24 sm:pt-32`}>
          <h2 id="story" className={`${big} mb-6 max-w-3xl lg:mb-0`}>{t("Watch a job get done.")}</h2>
          <Story />
        </section>

        <section className={`${wrap} pt-16`}><Talk /></section>

        <section aria-labelledby="rooms" className="pt-24 sm:pt-32">
          <div className={wrap}><h2 id="rooms" className={`${big} max-w-3xl`}>{t("A room for every part of the work.")}</h2></div>
          <ul className="rooms-row mt-10 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-8 [scrollbar-width:none] sm:gap-5" tabIndex={0} aria-label={t("What Fitwise looks after")}>
            {ROOMS.map((r) => (
              <li key={r.name} className="panel flex w-[82%] shrink-0 snap-center flex-col overflow-hidden rounded-[2.25rem] sm:w-[27rem]" style={{ ["--tone" as string]: r.tone }}>
                <Image src={r.picture} alt="" unoptimized placeholder="blur" className="scene-still aspect-[8/5] w-full object-cover" />
                <div className="p-7 sm:p-8"><h3 className="text-balance text-2xl font-semibold leading-tight tracking-[-0.02em]">{t(r.name)}</h3><p className="mt-2 text-pretty text-neutral-700">{t(r.text)}</p></div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="finish" className={`${wrap} pt-16 sm:pt-24`}>
          <Looks><div><h2 id="finish" className={big}>{t("Pick a colour. The room follows.")}</h2><p className="mt-5 max-w-xl text-pretty text-lg text-neutral-700">{t("Clients decide with their eyes. Change the look, and Fitwise keeps the budget and the stock in step.")}</p></div></Looks>
        </section>

        <section aria-labelledby="market" className={`${wrap} pt-24 sm:pt-32`}>
          <h2 id="market" className={`${big} max-w-4xl`}>{t("One marketplace for the whole fit-out.")}</h2>
          <p className="mt-5 max-w-2xl text-pretty text-lg text-neutral-600">{t("Shops from across the GCC sell furniture, finishes and services in one basket. Put any product straight into a quotation or a 3D room.")}</p>
          <ul className="mt-10 grid grid-cols-4 gap-2 sm:flex sm:gap-3">
            {FINISHES.map(([key, name]) => <li key={key} className="sample min-w-0 sm:flex-1"><span aria-hidden className={`mat mat-${key} block h-28 rounded-2xl sm:h-72 sm:rounded-[1.75rem]`} /><span className="mt-2 block text-center text-sm font-medium">{t(name)}</span></li>)}
          </ul>
          <div className="mt-8 flex flex-wrap gap-3"><Link href="/market" className={dark}>{t("Shop the marketplace")}</Link><Link href="/sell" className="press inline-block rounded-full border border-neutral-300 bg-white px-7 py-3.5 font-medium hover:bg-neutral-50">{t("Sell on it")}</Link></div>
        </section>

        <section className={`${wrap} py-24 sm:py-32`}>
          <div className="rounded-[2.5rem] bg-neutral-900 px-6 py-16 text-center text-white sm:py-24">
            <h2 className={`${big} mx-auto max-w-3xl`}>{t("Your next job could start here.")}</h2>
            <Link href="/signup" className="press mt-9 inline-block rounded-full bg-[#fff] px-8 py-4 font-medium text-[#1d1d1f] hover:bg-[#f5f5f7]">{t("Create your studio")}</Link>
          </div>
        </section>
      </main>
    </div>
    </SayWith>
  );
}
