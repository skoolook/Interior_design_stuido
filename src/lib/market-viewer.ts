import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { getCurrentUser, getUserStudios } from "./auth";
import { DEMO_EMAIL, isDemo } from "./demo-account";
import { readBasket, writeBasket, type BasketItem } from "./marketplace";
import { hasRealShops, shopOf, type Operator, type Side } from "./marketplace-service";
import { getSession } from "./session";

const inDemo = (email: string) => isDemo(email) || email.endsWith("@demo.fitwise.example");

/** Who is looking, and whether they see real shops or sample ones. */
export const viewer = cache(async () => {
  const user = await getCurrentUser();
  const demo = !!user && inDemo(user.email);
  const side: Side = { sample: demo || !(await hasRealShops()), demo };
  const [shop, studios, { studioId }] = await Promise.all([user ? shopOf(user.id) : null, user ? getUserStudios(user.id) : [], getSession()]);
  const studio = studios.find((s) => s.studioId === studioId) ?? studios[0] ?? null;
  // The demo's owner runs the sample marketplace. The real one is run by platform admins only.
  const operator: Operator | null = user?.email === DEMO_EMAIL ? { userId: user.id, sample: true } : user?.isPlatformAdmin && !demo ? { userId: user.id, sample: false } : null;
  return { user, demo, side, shop, studio, operator };
});

const BASKET = "basket";
const BASKET_ID = "basket_id";
export async function getBasket() {
  const jar = await cookies();
  return { items: readBasket(jar.get(BASKET)?.value), id: jar.get(BASKET_ID)?.value ?? "" };
}
/** Any change makes it a new basket, so an order already placed is never mistaken for this one. */
export async function setBasket(items: BasketItem[]) {
  const jar = await cookies();
  const opt = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 };
  if (!items.length) {
    jar.delete(BASKET);
    jar.delete(BASKET_ID);
    return;
  }
  jar.set(BASKET, writeBasket(items), opt);
  jar.set(BASKET_ID, crypto.randomUUID(), opt);
}
