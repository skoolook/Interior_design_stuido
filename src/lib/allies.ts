/** Ways to be recommended: who can send customers, what to offer them, and what to do first. No database, so it can be unit-tested. */
import { waNumber } from "./uae";

export type AllyKind = "building" | "developer" | "broker" | "mall" | "designer" | "company" | "client" | "supplier";
export type PlayStep = { day: number; title: string; note?: string };
type Kind = { label: string; plural: string; why: string; offer: string[]; steps: PlayStep[]; hello: string };
export const ALLIES: Record<AllyKind, Kind> = {
  building: {
    label: "Building manager", plural: "Building managers", why: "Every fit-out in the building needs their permission, and new owners ask them who to call.",
    offer: ["A fixed price for touch-ups between tenants", "Clean, quiet work, with papers complete the first time", "A page of their own for owners and tenants, with a QR code for the lobby"],
    steps: [{ day: 1, title: "Send your company papers and ask to join the list of approved contractors", note: "Licence, insurance, two finished jobs in towers like theirs" }, { day: 5, title: "Meet them and learn their fit-out rules", note: "Working hours, deposit, lift booking, who signs" }, { day: 12, title: "Offer a welcome sheet for new owners, with your link" }, { day: 30, title: "Ask who moves in next month" }],
    hello: "Hello {name}, {me} from {studio}. We do fit-outs in residential and office towers. We'd like to join your list of approved contractors and make fit-outs in your building easier for your team. Could we come by for fifteen minutes?",
  },
  developer: {
    label: "Developer", plural: "Developers", why: "One show unit can lead to a whole tower, and buyers want someone who knows the floor plans.",
    offer: ["Furnished packages for each unit type, at a fixed price", "A show unit that helps them sell", "Handover snagging and fixes"],
    steps: [{ day: 1, title: "Make a furnished 3D room for one of their unit types" }, { day: 4, title: "Show it to their sales or handover team" }, { day: 14, title: "Offer packages for buyers in three price levels" }, { day: 45, title: "Ask for the next handover dates" }],
    hello: "Hello {name}, {me} from {studio}. We prepared a furnished layout for one of your unit types, with a fixed price. Your buyers could see it at handover. May I show it to you?",
  },
  broker: {
    label: "Property broker", plural: "Property brokers", why: "They know about a sale weeks before the owner looks for a studio.",
    offer: ["A quick price range they can show during a viewing", "A furnished picture of an empty unit", "A reward for each signed job"],
    steps: [{ day: 1, title: "Offer to furnish one of their empty listings in 3D" }, { day: 7, title: "Send them their own link and explain the reward" }, { day: 30, title: "Tell them what happened to the people they sent" }],
    hello: "Hello {name}, {me} from {studio}. Empty units are hard to imagine. Send us a floor plan and we'll give you a furnished picture and a price range for your next viewing. Shall we try one?",
  },
  mall: {
    label: "Mall or landlord", plural: "Malls and landlords", why: "Their leasing team knows which shops and offices open next.",
    offer: ["Drawings that follow their fit-out guide", "On-time openings, with night work", "Reinstatement when a tenant leaves"],
    steps: [{ day: 1, title: "Get their fit-out guide and tenant coordination contact" }, { day: 7, title: "Ask to be named in the welcome pack for tenants" }, { day: 30, title: "Ask about shops that open in the next six months" }],
    hello: "Hello {name}, {me} from {studio}. We build shops and offices to landlords' fit-out guides. Could you share yours, and tell us how a studio gets into your welcome pack for tenants?",
  },
  designer: {
    label: "Architect or designer", plural: "Architects and designers", why: "Many draw and don't build. They need a contractor who respects the drawing.",
    offer: ["Shop drawings and samples for their approval", "Their name stays on the work", "Joinery made to measure"],
    steps: [{ day: 1, title: "Show a detail you built from another designer's drawing" }, { day: 10, title: "Offer to price a job they have on the table" }, { day: 40, title: "Invite them to a site before handover" }],
    hello: "Hello {name}, {me} from {studio}. We build other people's designs the way they were drawn, with samples for approval. Is there a job on your table we could price?",
  },
  company: {
    label: "Company", plural: "Companies", why: "Staff who move to the UAE need homes furnished, and offices grow.",
    offer: ["A staff price on furniture packages", "One contact for all their offices"],
    steps: [{ day: 1, title: "Find who looks after offices and staff housing" }, { day: 7, title: "Send a staff offer with their own link" }, { day: 45, title: "Ask about the next office or new arrivals" }],
    hello: "Hello {name}, {me} from {studio}. We furnish homes and offices, and would like to offer your colleagues a staff price with one contact for everything. Who should I speak to?",
  },
  client: {
    label: "Client who brings others", plural: "Clients who bring others", why: "A friend's finished home sells better than any advert.",
    offer: ["A reward or a free touch-up for each friend who signs", "First look at new collections", "An evening for friends in their finished space, if they like"],
    steps: [{ day: 1, title: "Thank them, and send their link" }, { day: 14, title: "Ask if you may take photos of the finished space" }, { day: 60, title: "Offer the free touch-up, and ask who is planning something" }],
    hello: "Hello {name}, {me} from {studio}. Thank you for trusting us with your space. If a friend is planning something, this link brings them straight to me, and there is a thank-you for you too.",
  },
  supplier: {
    label: "Supplier or showroom", plural: "Suppliers and showrooms", why: "People buy tiles and kitchens before they find someone to fit them.",
    offer: ["Your samples in their showroom, theirs in yours", "Fitting for what they sell"],
    steps: [{ day: 1, title: "Offer to fit what they sell" }, { day: 10, title: "Put your card with the QR code on their counter" }, { day: 40, title: "Compare who sent whom" }],
    hello: "Hello {name}, {me} from {studio}. Your customers often ask who can fit what they buy. We can. Shall we send each other customers?",
  },
};
export const ALLY_KINDS = Object.keys(ALLIES) as AllyKind[];
export const isKind = (v: unknown): v is AllyKind => typeof v === "string" && Object.hasOwn(ALLIES, v);
export const ALLY_STATUS = { idea: "To approach", talking: "Talking", active: "Working together", paused: "Paused" } as const;

const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Whether a partner looks after the place of a lead. Whole words, so "Marina" isn't found in "Marinara". */
export function looksAfter(places: string[], building: string | null, community: string | null) {
  const where = [building, community].filter((x): x is string => !!x).map((x) => ` ${plain(x)} `);
  return places.some((p) => { const k = plain(p); return k.length >= 3 && where.some((w) => w.includes(` ${k} `)); });
}
/** What a signed job is worth to whoever sent it. */
export const rewardFor = (a: { rewardBps: number; rewardAed: number }, netFils: number) => Math.round((netFils * a.rewardBps) / 10_000) + a.rewardAed * 100;
export const rewardText = (a: { rewardBps: number; rewardAed: number }) => [a.rewardBps ? `${a.rewardBps / 100}% of each signed job` : "", a.rewardAed ? `AED ${a.rewardAed.toLocaleString("en-US")} for each signed job` : ""].filter(Boolean).join(" and ") || "No reward";
export const helloText = (kind: AllyKind, v: { name: string; me: string; studio: string }) => ALLIES[kind].hello.replace("{name}", v.name).replace("{me}", v.me).replace("{studio}", v.studio);
export const helloLink = (phone: string | null, text: string) => (waNumber(phone) ? `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}` : null);
