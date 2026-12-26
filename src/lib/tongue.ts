import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { ARABIC } from "./arabic";
import { ENGLISH, tongueOf } from "./say";

export const LANG_COOKIE = "lang";
const inArabic = tongueOf("ar", ARABIC);
/** The language of this phone or computer. A shared sign-in can't change it for anyone else. */
export const tongue = cache(async () => ((await cookies()).get(LANG_COOKIE)?.value === "ar" ? inArabic : ENGLISH));
