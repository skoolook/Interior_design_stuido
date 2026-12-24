import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { studios } from "@/db/schema";
import { categories, roomByToken, roomView } from "@/lib/room-service";
import { ClientRoom } from "./client-room";

export const metadata: Metadata = { title: "Your room in 3D", robots: { index: false, follow: false } };

export default async function ClientRoomPage({ params }: PageProps<"/room/[token]">) {
  const { token } = await params;
  const room = await roomByToken(token);
  if (!room) notFound();
  const [[studio], view, cats] = await Promise.all([db.select({ name: studios.name }).from(studios).where(eq(studios.id, room.studioId)), roomView(room, false), categories(room.studioId, true)]);
  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:py-10">
      <p className="text-sm text-neutral-600">{studio.name}</p>
      <h1 className="mb-5 mt-1 text-balance text-3xl font-semibold tracking-tight sm:text-5xl">{room.name}</h1>
      <ClientRoom token={token} view={view} data={room.data} name={room.name} chosenBy={room.chosenBy} categories={cats.map((c) => ({ name: c.name, count: c.count }))} />
    </main>
  );
}
