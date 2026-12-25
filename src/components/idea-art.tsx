import Image, { type StaticImageData } from "next/image";
import auto from "@/scenes/auto.webp";
import bill from "@/scenes/bill.webp";
import design from "@/scenes/design.webp";
import gate from "@/scenes/logistics.webp";
import order from "@/scenes/order.webp";
import people from "@/scenes/team.webp";
import plan from "@/scenes/plan.webp";
import price from "@/scenes/price.webp";
import talk from "@/scenes/tasks.webp";

/** A small still life for each kind of ready work, so a card is recognised before it is read. */
const OF: Record<string, StaticImageData> = { po: order, submit: order, award: order, quote: price, draft: price, bill, invoice: bill, plan, options: design, rfq: talk, bargain: talk, ask: talk, pass: gate, give: people, share: people, auto };

export function IdeaArt({ id, className = "" }: { /** The idea's key. */ id: string; className?: string }) {
  return <Image src={OF[id.split(":")[1]] ?? auto} alt="" unoptimized placeholder="blur" className={`scene-still object-cover ${className}`} />;
}
