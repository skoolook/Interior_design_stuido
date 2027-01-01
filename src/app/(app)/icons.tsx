import { cx } from "@/components/ui";

const LINK = "M9 15l6-6M10 6l2-2a4 4 0 016 6l-2 2M14 18l-2 2a4 4 0 01-6-6l2-2";
const ICONS = {
  "/dashboard": "M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z",
  "/board": "M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v7h-4z",
  "/automations": "M13 3L5 14h6l-1 7 8-11h-6z",
  "/overview": "M4 20V10M10 20V4M16 20v-8M22 20H2",
  "/quotes": "M7 3h8l4 4v14H7zM15 3v4h4M10 12h6M10 16h6",
  "/messages": "M4 5h16v11H10l-4.500 4v-4H4zM8 9.500h8M8 12.500h5",
  "/tasks": "M5 12.500l4.500 4.500L19 7.500",
  "/site": "M4 17h16M6 17v-3a6 6 0 0112 0v3M10 8.500V6h4v2.500M3 20h18",
  "/projects": "M3 7h11v3H3zM7 12h12v3H7zM11 17h10v3H11z",
  "/logistics": "M2 6h12v10H2zM14 10h4l4 3v3h-8zM6 19a2 2 0 100-4 2 2 0 000 4M17.500 19a2 2 0 100-4 2 2 0 000 4",
  "/catalogue": "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM16.500 13v7M13 16.500h7",
  "/experience": "M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9",
  "/design": "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM8.500 12l2.500 2.500 4.500-5",
  "/market": "M4 9l1.500-5h13L20 9M4 9v11h16V9M4 9a2.670 2.670 0 0 0 5.330 0 2.670 2.670 0 0 0 5.330 0A2.670 2.670 0 0 0 20 9M9.500 20v-6h5v6",
  "/materials": "M4 5h10v6H4zM14 7h4v4H8v9h4v-6M4 14h2",
  "/leads": "M4 5h16l-6 8v6l-4-2v-4z",
  "/customers": "M5 3h14v18H5zM9.500 9.500a2.500 2.500 0 105 0 2.500 2.500 0 00-5 0M8 17c0-2.500 2-3.500 4-3.500s4 1 4 3.500M2.500 8H5M2.500 16H5",
  "/procurement": "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  "/accounts": "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  "/reports": "M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7M12.5 12v7",
  "/spending": "M4 7h14a2 2 0 012 2v9a2 2 0 01-2 2H4zM4 7l11-3v3M16 13.500h.01",
  "/team": "M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 010 6M18 14c2 1 3 3 3 6",
  "/partners": LINK,
  "/referrals": LINK,
  "/settings": "M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4",
  "/admin": "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l4 4",
  more: "M5 12h.01M12 12h.01M19 12h.01",
};

export function Icon({ name, className }: { name: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cx("shrink-0", className)}
      fill="none"
      stroke="currentColor"
      strokeWidth={name === "more" ? 3 : 1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name as keyof typeof ICONS]} />
    </svg>
  );
}

/** Each part of the studio has its own material, so the menu can be read by colour as well. */
const TILES: Record<string, string> = { Sales: "tile-brand", Design: "tile-brand-soft", Delivery: "tile-brass", Studio: "tile-brand-deep" };
export function IconTile({ name, group, className }: { name: string; group?: string; className?: string }) {
  return <span aria-hidden className={cx("tile grid shrink-0 place-items-center rounded-[28%] text-[#fff]", TILES[group ?? ""] ?? "tile-ink", className)}><Icon name={name} className="h-[62%] w-[62%]" /></span>;
}
