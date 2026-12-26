/** Works out how a flat product looks from its name: colour and pattern. */
import type { Pattern } from "./materials";
import { tint } from "./tint";

const WOODY = /\b(oak|walnut|teak|wenge|ash|maple|beech|cherry|mahogany|rosewood|ebony|birch|sapele|bamboo|pine|ipe)\b/i;
const MARBLE = /carrara|calacatta|statuario|marfil|botticino|travertine|emperador|marquina|levanto|guatemala|forest brown|pietra|onyx|volakas|omani beige|marble/i;
export function finishOf(name: string, category = ""): { colour: string; pattern: Pattern } | null {
  const colour = tint(name);
  if (!colour) return null;
  const c = category.toLowerCase();
  const pattern: Pattern =
    /slatted|fluted|baffle|reeded/i.test(name) ? "fluted"
    : WOODY.test(name) ? (/floor|plank|deck/i.test(`${c} ${name}`) ? "planks" : "wood")
    : /terrazzo|granite|flake/i.test(name) ? "terrazzo"
    : MARBLE.test(name) ? "marble"
    : /carpet|fabric|curtain|cushion|linen|weave|bouclé|chenille|felt|grasscloth/i.test(`${c} ${name}`) && !/velvet|leather/i.test(name) ? "weave"
    : /tile|mosaic|zellige|paver/i.test(name) && !/trim|grout|adhesive/i.test(name) ? "tile"
    : /chrome|brass|steel|gold|copper|gunmetal|bronze|nickel/i.test(name) ? "metal"
    : "plain";
  return { colour, pattern };
}
