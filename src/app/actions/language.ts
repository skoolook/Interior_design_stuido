"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { LANG_COOKIE } from "@/lib/tongue";

export async function setLanguage(fd: FormData) {
  (await cookies()).set(LANG_COOKIE, fd.get("lang") === "ar" ? "ar" : "en", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86_400 });
  revalidatePath("/", "layout");
}
