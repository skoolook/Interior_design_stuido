import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { counted } from "./crowd";

export const forPeople = cache(async () => {
  const place = (await headers()).get("x-real-ip")?.trim();
  if (place && !counted(place, Date.now())) redirect("/slow");
});
