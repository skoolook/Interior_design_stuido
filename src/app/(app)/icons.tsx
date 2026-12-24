import { cx } from "@/components/ui";

const LINK = "M9 15l6-6M10 6l2-2a4 4 0 016 6l-2 2M14 18l-2 2a4 4 0 01-6-6l2-2";
const ICONS = {
  "/dashboard": "M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z",
  "/leads": "M4 5h16l-6 8v6l-4-2v-4z",
  "/procurement": "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  "/accounts": "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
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
