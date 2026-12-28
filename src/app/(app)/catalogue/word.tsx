import type { Tongue } from "@/lib/say";
import type { Word } from "@/lib/papers";
import { Tag } from "../leads/badges";

const SAY: Record<Word, string> = { shelf: "In our store", sure: "Confirmed", order: "To order", ask: "Ask first", gone: "Not available" };
/** Whether a product can be promised to a client today. */
export const WordTag = ({ word, days, t }: { word: Word; days?: number | null; t: Tongue["t"] }) => (
  <Tag tone={word === "gone" ? "red" : word === "ask" ? "outline" : word === "order" ? "quiet" : "solid"}>{word === "order" && days ? t("{n} days to order", { n: days }) : t(SAY[word])}</Tag>
);
