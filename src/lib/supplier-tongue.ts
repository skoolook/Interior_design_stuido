import "server-only";
import { cookies } from "next/headers";
import { ARABIC } from "./arabic";
import { ENGLISH, tongueOf, type Lang } from "./say";
import { LANG_COOKIE } from "./tongue";

/**
 * The language of a supplier's page. What this phone chose comes first, then the language of the message
 * the link came in, then the one the studio writes to them in.
 */
export async function supplierTongue(asked: unknown, usual: Lang) {
  const chosen = (await cookies()).get(LANG_COOKIE)?.value;
  const lang = [chosen, asked, usual].find((l) => l === "ar" || l === "en");
  return lang === "ar" ? tongueOf("ar", ARABIC) : ENGLISH;
}
