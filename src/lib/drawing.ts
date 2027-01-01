import type { Prim, Slot } from "@/lib/shapes";

export const FIXED: Record<Exclude<Slot, "main" | "cushion" | "second">, string> = { dark: "#3a3a3c", metal: "#b3935a", white: "#f1efeb", glass: "#cfdde2", green: "#5f7a52", light: "#ffe6b8", screen: "#1b1c1f", wood: "#a67c52" };

/**
 * The order to paint in, far to near. One piece is behind another when it ends
 * before the other starts in any direction. Pieces that cut into each other have
 * no true order, so their middles decide.
 */
export function farFirst(prims: Prim[]) {
  const key = (p: Prim) => p.at[0] + p.size[0] / 2 + p.at[1] + p.size[1] / 2 + p.at[2] + p.size[2] / 2;
  const behind = (a: Prim, b: Prim) => {
    let [yes, no] = [0, 0];
    for (const i of [0, 1, 2]) {
      const slack = Math.min(a.size[i], b.size[i]) * 0.35;
      if (a.at[i] + a.size[i] <= b.at[i] + slack) yes++;
      if (b.at[i] + b.size[i] <= a.at[i] + slack) no++;
    }
    return yes && !no;
  };
  const left = [...prims].sort((a, b) => key(a) - key(b));
  const out: Prim[] = [];
  while (left.length) {
    const n = left.findIndex((p) => !left.some((o) => o !== p && behind(o, p)));
    out.push(...left.splice(Math.max(0, n), 1));
  }
  return out;
}
