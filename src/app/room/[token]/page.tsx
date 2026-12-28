import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { studios } from "@/db/schema";
import { categories, roomByToken, roomView } from "@/lib/room-service";
import { LanguageButton, SayIn } from "@/components/say";
import { ARABIC } from "@/lib/arabic";
import { tongue } from "@/lib/tongue";
import { ClientRoom } from "./client-room";

export const metadata: Metadata = { title: "Your room in 3D", robots: { index: false, follow: false } };

export default async function ClientRoomPage({ params }: PageProps<"/room/[token]">) {
  const { token } = await params;
  const room = await roomByToken(token);
  if (!room) notFound();
  const [[studio], view, cats] = await Promise.all([db.select({ name: studios.name }).from(studios).where(eq(studios.id, room.studioId)), roomView(room, false), categories(room.studioId, true)]);
  const { lang, around } = await tongue();
  return (
    <SayIn words={lang === "ar" ? ARABIC : null}>
    <main {...around} className="mx-auto max-w-7xl px-4 py-6 sm:py-10">
      <div className="flex items-center justify-between gap-4 text-sm text-neutral-600"><bdi>{studio.name}</bdi><LanguageButton arabic={lang === "ar"} className="press rounded-full border border-neutral-300 px-3.5 py-1.5 font-medium text-neutral-900" /></div>
      <h1 className="mb-5 mt-1 text-balance text-3xl font-semibold tracking-tight sm:text-5xl"><bdi>{room.name}</bdi></h1>
      <ClientRoom token={token} view={view} data={room.data} name={room.name} chosenBy={room.chosenBy} categories={cats.map((c) => ({ name: c.name, count: c.count }))} />
    </main>
    </SayIn>
  );
}
