"use client";

import Image, { type StaticImageData } from "next/image";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import accounts from "@/scenes/accounts.webp";
import design from "@/scenes/design.webp";
import leads from "@/scenes/leads.webp";
import living from "@/scenes/day.webp";
import logistics from "@/scenes/logistics.webp";
import overview from "@/scenes/overview.webp";
import procurement from "@/scenes/procurement.webp";
import projects from "@/scenes/projects.webp";
import quotes from "@/scenes/quotes.webp";
import tasks from "@/scenes/tasks.webp";
import team from "@/scenes/team.webp";

/** Every part of the studio is a real room, with the colour of its wall. The words stand on that plain colour, never on the picture. */
const SAND = "#f6ecdc", BLUSH = "#f8e4da", SKY = "#e2edf5", LEAF = "#e8eee0", ROSE = "#f8e3e6", LILAC = "#e5e9f6", AQUA = "#dff0f1", MINT = "#dfeee5";
const ROOM: Record<string, [StaticImageData, string]> = {
  leads: [leads, BLUSH], customers: [overview, SKY], partners: [tasks, ROSE], referrals: [tasks, ROSE], quotes: [quotes, SAND], overview: [overview, SKY], accounts: [accounts, LEAF], admin: [team, LILAC],
  survey: [design, AQUA], design: [design, AQUA], experience: [living, SAND], catalogue: [design, AQUA], materials: [design, AQUA], procurement: [procurement, BLUSH], logistics: [logistics, SAND],
  projects: [projects, MINT], site: [projects, MINT], tasks: [tasks, ROSE], messages: [tasks, ROSE], board: [overview, SKY], team: [team, LILAC], automations: [team, LILAC], settings: [quotes, SAND],
};

export function SceneHeader({ children }: { children: ReactNode }) {
  const [picture, tone] = ROOM[usePathname().split("/")[1]] ?? [living, SAND];
  return (
    <div className="scene-wall panel mb-6 flex flex-col rounded-[2.25rem] sm:min-h-72 sm:flex-row sm:items-stretch md:mb-8" style={{ ["--tone" as string]: tone }}>
      <div className="scene relative h-44 w-full shrink-0 overflow-hidden rounded-t-[2.25rem] print:hidden sm:order-last sm:h-auto sm:w-[46%] sm:rounded-l-none sm:rounded-r-[2.25rem]">
        <Image src={picture} alt="" fill unoptimized preload placeholder="blur" className="object-cover" />
      </div>
      <div className="relative flex min-w-0 flex-1 flex-col justify-center p-6 sm:py-10 sm:pl-10 sm:pr-6">{children}</div>
    </div>
  );
}
