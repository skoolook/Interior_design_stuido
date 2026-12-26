import Image from "next/image";
import a1 from "@/scenes/r1a.webp";
import a2 from "@/scenes/r2a.webp";
import a3 from "@/scenes/r3a.webp";
import a4 from "@/scenes/r4a.webp";
import a5 from "@/scenes/r5a.webp";
import b4 from "@/scenes/r4b.webp";
import b5 from "@/scenes/r5b.webp";
import { cx } from "./ui";

/** Bare walls, painted, curtains, furnished, lived in. Two looks, always the same one for a job. */
const LOOKS = [[a1, a2, a3, a4, a5], [a1, a2, a3, b4, b5]];

/** A room that finishes itself as the job does. The words next to it say the same. */
export function RoomProgress({ id, progress, className }: { id: string; progress: number; className?: string }) {
  const step = progress >= 95 ? 4 : progress >= 70 ? 3 : progress >= 45 ? 2 : progress >= 20 ? 1 : 0;
  return <Image src={LOOKS[parseInt(id.slice(0, 4), 16) % 2][step]} alt="" unoptimized placeholder="blur" className={cx("scene-still block w-full object-cover", className)} />;
}
