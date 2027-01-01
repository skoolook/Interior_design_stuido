/** Colour names used in the library, so a product's picture shows the colour in its name. */
export const COLOURS: Record<string, string> = {
  // Whites, greys, darks
  "Pure white": "#f7f7f4", "Warm white": "#f3eee2", "Off-white": "#efeae0", Ivory: "#efe6d0", Cream: "#ece0c5", Pearl: "#e6e1d6", "Light grey": "#c9cac9", "Mid grey": "#9b9d9e", "Dove grey": "#b4b2ae", "Dark grey": "#5c5e60", Graphite: "#45474a", Anthracite: "#383b3f", Charcoal: "#33343a", Black: "#1f1f21", "Matt black": "#232324",
  // Earth
  Beige: "#d8c7a8", Sand: "#d6c09a", "Desert sand": "#c9a97c", Taupe: "#9a8a7a", Greige: "#b9afa1", Mushroom: "#ab9e90", Camel: "#b98d5b", Tan: "#b68a5f", Cognac: "#9c5a33", Tobacco: "#74502f", Chocolate: "#4b3326", Espresso: "#37271f", Terracotta: "#b7613f", Rust: "#a2502e", Clay: "#b98468", Saffron: "#d99a2b", Mustard: "#c4952f", Ochre: "#bf8a34", Gold: "#c5a052",
  // Colours
  Blush: "#dfb9ad", Rose: "#c98f8d", Burgundy: "#6b2430", "Ruby red": "#9b2130", Plum: "#5a3348", Lavender: "#a99bbd", "Navy blue": "#22304f", "Midnight blue": "#1d2740", "Royal blue": "#2f4d94", "Gulf blue": "#2f7794", "Sky blue": "#a5c4d6", Teal: "#23656b", Turquoise: "#3aa2a0", "Emerald green": "#1e6a4c", "Forest green": "#2f4a37", "Sage green": "#9aa68c", "Olive green": "#767547", "Mint green": "#bcd6c4",
  // Woods
  "Natural oak": "#cda878", "Light oak": "#dcc09a", "Smoked oak": "#7a5d45", "Grey oak": "#a59a8b", "Rustic oak": "#b78a58", "Bleached oak": "#e0cfb4", "American walnut": "#6d4a34", "Dark walnut": "#4c3427", Teak: "#a9713f", Wenge: "#3b2b25", Ash: "#d8c4a3", "Black ash": "#3a3634", Maple: "#e0c090", Beech: "#d7ab7c", Cherry: "#9a5434", Mahogany: "#6e3324", Rosewood: "#58291f", Ebony: "#2c2422", Birch: "#e4cfa9", Sapele: "#8a4a32", Bamboo: "#cfa968", Pine: "#e0bd85",
  // Stones
  Carrara: "#e4e5e4", Calacatta: "#efece6", Statuario: "#f0f0ee", "Crema Marfil": "#e3d3b6", "Botticino": "#dccdb0", "Omani beige": "#d9c7a5", "Silver travertine": "#b9afa2", "Classic travertine": "#d5bd97", "Emperador dark": "#5b4336", "Emperador light": "#a5886c", "Nero Marquina": "#232325", "Rosso Levanto": "#5d2f30", "Verde Guatemala": "#2d4c3c", "Forest brown": "#5b4a33", "Pietra grey": "#4d4c4b", Onyx: "#dfc592", "Volakas": "#ebe8e3", "Absolute black": "#1d1d1f", "Giallo granite": "#c9a86f", "Steel grey granite": "#5d6164", "Sandstone": "#d0b286", Slate: "#4a4f52", Basalt: "#4b4b4c", Limestone: "#d4c8b2", "Terrazzo white": "#e8e5de", "Terrazzo grey": "#aeadaa", "Concrete light": "#c2c0bb", "Concrete dark": "#75746f",
  // Metals
  Chrome: "#cfd3d6", "Brushed nickel": "#b4afa6", "Satin nickel": "#bab6ad", "Stainless steel": "#bfc2c4", "Brushed brass": "#bd9a5a", "Polished gold": "#d1a953", "Antique brass": "#8a6b3c", "Rose gold": "#c98f77", Copper: "#b4714c", Gunmetal: "#53565a", "Oil-rubbed bronze": "#4a382c", "Champagne": "#d2bf9d", Silver: "#c7c9cb", Bronze: "#6d5436",
  // Glass
  "Clear glass": "#dbe8e8", "Extra-clear glass": "#e8f1f0", "Bronze glass": "#a38c74", "Grey glass": "#87908f", "Frosted glass": "#e3ebea", "Reeded glass": "#d3e0df",
};
const NAMES = Object.keys(COLOURS).sort((a, b) => b.length - a.length);
/** The colour a product is named after, if any. Colours stand at the end of a name, after a comma. */
export function tint(name: string) {
  const parts = name.split(", ").slice(1);
  for (const p of parts.reverse()) {
    const hit = NAMES.find((n) => p === n || p.startsWith(`${n} `));
    if (hit) return COLOURS[hit];
  }
  return null;
}
