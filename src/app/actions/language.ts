"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { deviceSpeaks } from "@/lib/assistant-service";
import { getSession } from "@/lib/session";
import { LANG_COOKIE } from "@/lib/tongue";

export async function setLanguage(fd: FormData) {
  const lang = fd.get("lang") === "ar" ? "ar" : "en";
  (await cookies()).set(LANG_COOKIE, lang, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86_400 });
  // Reminders on this phone follow.
  const s = await getSession();
  await deviceSpeaks(s.device, s.userId, lang);
  revalidatePath("/", "layout");
}
