import type { CSSProperties } from "react";
import type { Mat } from "@/lib/materials";

/** What a material looks like, small. */
export function swatch(m: Pick<Mat, "colour" | "pattern" | "photo">): CSSProperties {
  if (m.photo) return { backgroundColor: m.colour, backgroundImage: `url(${m.photo})`, backgroundSize: "cover" };
  const dark = `color-mix(in srgb, ${m.colour}, #000 22%)`;
  const light = `color-mix(in srgb, ${m.colour}, #fff 30%)`;
  const image: Partial<Record<Mat["pattern"], string>> = {
    wood: `repeating-linear-gradient(92deg, ${dark} 0 1px, transparent 1px 5px, ${light} 5px 6px, transparent 6px 11px)`,
    planks: `repeating-linear-gradient(90deg, ${dark} 0 1px, transparent 1px 14px), repeating-linear-gradient(91deg, ${light} 0 1px, transparent 1px 5px)`,
    fluted: `repeating-linear-gradient(90deg, ${dark} 0 2px, transparent 2px 4px, ${light} 4px 5px, transparent 5px 8px)`,
    marble: `linear-gradient(118deg, transparent 42%, ${dark} 44%, transparent 47%), linear-gradient(64deg, transparent 60%, ${light} 63%, transparent 66%)`,
    terrazzo: `radial-gradient(circle at 25% 30%, ${dark} 0 9%, transparent 10%), radial-gradient(circle at 70% 65%, #a56a4c 0 8%, transparent 9%), radial-gradient(circle at 60% 20%, ${light} 0 7%, transparent 8%), radial-gradient(circle at 25% 80%, #6f7d70 0 7%, transparent 8%)`,
    weave: `repeating-linear-gradient(0deg, ${dark} 0 1px, transparent 1px 3px), repeating-linear-gradient(90deg, ${light} 0 1px, transparent 1px 3px)`,
    tile: `linear-gradient(${dark} 1px, transparent 1px), linear-gradient(90deg, ${dark} 1px, transparent 1px)`,
    metal: `linear-gradient(100deg, ${dark}, ${light} 45%, ${dark})`,
  };
  return { backgroundColor: m.colour, backgroundImage: image[m.pattern], backgroundSize: m.pattern === "tile" ? "14px 14px" : undefined };
}
