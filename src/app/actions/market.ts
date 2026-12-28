"use server";

import { checkPassword } from "@/lib/account-service";
import { SLOW_DOWN, tooMany } from "@/lib/throttle";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser, requireStudio } from "@/lib/auth";
import { codeFrom } from "@/lib/catalogue";
import { formAmount, formDay, formInt, formQty, formText } from "@/lib/form-values";
import { getBasket, setBasket, viewer } from "@/lib/market-viewer";
import { MAX_BASKET, ORDER_STATUS, PAY_BY, type PayBy } from "@/lib/marketplace";
import * as svc from "@/lib/marketplace-service";
import { joinFeed, leaveFeed, stillRight } from "@/lib/feed-service";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, fail } from "@/lib/procurement-service";
import { setSession } from "@/lib/session";
import type { FormState } from "./auth";

/** Actions of the marketplace. Buyers need no account; shops and the marketplace desk do. */

async function run(work: () => Promise<string | void>): Promise<FormState> {
  let ok: string | void;
  try {
    ok = await work();
  } catch (e) {
    if (e instanceof ProcurementError) return { error: e.message };
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    throw e;
  }
  revalidatePath("/market", "layout");
  revalidatePath("/sell", "layout");
  return { ok: ok ?? "Saved" };
}
const id = z.string().uuid("Something went wrong. Reload the page and try again.");
const need = (label: string, max = 200) => z.string({ error: `Enter ${label}` }).trim().min(2, `Enter ${label}`).max(max, "That text is too long");
const short = (max: number) => formText.refine((v) => !v || v.length <= max, "That text is too long");
const phone = z.string({ error: "Enter a phone number" }).trim().regex(/^\+?[\d\s()-]{7,20}$/, "Enter a phone number").transform((v) => v.replace(/[^\d+]/g, ""));
const email = z.string({ error: "Enter an email address" }).trim().toLowerCase().email("Enter a valid email address");
const trn = short(20).refine((v) => !v || /^\d{15}$/.test(v), "A VAT number (TRN) has 15 digits");

// Buying ---------------------------------------------------------------------------

export async function addToBasket(_: FormState, fd: FormData): Promise<FormState> {
  return run(async () => {
    const item = { id: id.parse(fd.get("id")), quantity: formQty("The quantity").parse(fd.get("quantity")) };
    const { side } = await viewer();
    const { items } = await getBasket();
    const had = items.find((i) => i.id === item.id);
    const next = { ...item, quantity: item.quantity + (had?.quantity ?? 0) };
    if (!had && items.length >= MAX_BASKET) fail(`A basket holds up to ${MAX_BASKET} products`);
    const line = (await svc.basketView(side, [next])).parts[0]?.lines[0];
    if (!line) fail("This product is no longer sold");
    if (line.problem) fail(line.problem);
    await setBasket(had ? items.map((i) => (i.id === item.id ? next : i)) : [...items, item]);
    return "In your basket";
  });
}
export async function changeBasket(_: FormState, fd: FormData): Promise<FormState> {
  return run(async () => {
    const key = id.parse(fd.get("id"));
    const { items } = await getBasket();
    if (fd.get("intent") === "remove") return void (await setBasket(items.filter((i) => i.id !== key)));
    const quantity = formQty("The quantity").parse(fd.get("quantity"));
    await setBasket(quantity ? items.map((i) => (i.id === key ? { ...i, quantity } : i)) : items.filter((i) => i.id !== key));
    return "Changed";
  });
}
export async function checkout(_: FormState, fd: FormData): Promise<FormState> {
  let token = "";
  const r = await run(async () => {
    const [{ items, id: basketId }, { user, side, studio }] = await Promise.all([getBasket(), viewer()]);
    if (!basketId || fd.get("basketId") !== basketId) fail("Your basket has changed. Check it, then order.");
    const payBy: Record<string, PayBy> = {};
    for (const [k, v] of fd) if (k.startsWith("pay:")) payBy[k.slice(4)] = z.enum(PAY_BY).parse(v);
    token = await svc.placeOrder(side, {
      items, basketId, payBy, expectedFils: z.coerce.number().int().parse(fd.get("total")), buyerId: user?.id ?? null, studioId: studio?.studioId ?? null,
      buyer: { name: need("your name").parse(fd.get("name")), phone: phone.parse(fd.get("phone")), email: fd.get("email") ? email.parse(fd.get("email")) : null, trn: trn.parse(fd.get("trn")), area: String(fd.get("area") ?? ""), address: need("the address", 500).parse(fd.get("address")), note: short(1_000).parse(fd.get("note")) },
    });
    await setBasket([]);
  });
  if (token) redirect(`/market/orders/${token}?new=1`);
  return r;
}
const tokenOf = (fd: FormData) => z.string().min(20).max(100).parse(fd.get("token"));
const message = z.string({ error: "Write a message" }).trim().min(1, "Write a message").max(1_000, "That message is too long");
export async function buyerOrder(_: FormState, fd: FormData): Promise<FormState> {
  return run(async () => {
    const [token, order] = [tokenOf(fd), id.parse(fd.get("id"))];
    switch (fd.get("intent")) {
      case "cancel":
        await svc.moveOrder({ by: "buyer", token }, order, "cancelled");
        return "Your order is cancelled";
      case "review":
        await svc.writeReview(token, order, z.coerce.number({ error: "Choose the stars" }).int().min(1, "Choose the stars").max(5).parse(fd.get("stars") ?? 0), short(1_000).parse(fd.get("body")));
        return "Thank you for your review";
      default:
        await svc.writeMessage({ by: "buyer", token }, order, message.parse(fd.get("body")));
        return "Sent";
    }
  });
}
export async function takeProduct(_: FormState, fd: FormData): Promise<FormState> {
  return run(async () => {
    const { side } = await viewer();
    const r = await svc.takeToCatalogue(actorOf(await requireStudio()), side, id.parse(fd.get("id")), formInt("Your addition", 0, 1_000).parse(fd.get("markup")) ?? 40);
    return r.fresh ? "In your catalogue. You can quote it and put it in a 3D room now." : "It is in your catalogue already";
  });
}

// Selling ---------------------------------------------------------------------------

const readShop = (fd: FormData): svc.ShopInput => ({
  name: need("the shop's name", 100).parse(fd.get("name")),
  about: short(1_000).parse(fd.get("about")),
  brandColor: z.string().regex(/^#[0-9a-f]{6}$/i, "Choose a colour").parse(fd.get("brandColor")),
  contactName: need("who to contact").parse(fd.get("contactName")),
  phone: phone.parse(fd.get("phone")),
  email: email.parse(fd.get("email")),
  licenceNo: need("the trade licence number", 60).parse(fd.get("licenceNo")),
  licenceExpiry: formDay("licence date").refine((v) => !!v, "Enter when the licence runs out").parse(fd.get("licenceExpiry"))!,
  trn: trn.parse(fd.get("trn")),
  areas: fd.getAll("areas").map(String),
  payBy: z.array(z.enum(PAY_BY)).parse(fd.getAll("payBy")),
  bankDetails: short(500).parse(fd.get("bankDetails")),
  deliveryFils: formAmount("Delivery").parse(fd.get("delivery")) ?? 0,
  freeFromFils: formAmount("Free delivery").parse(fd.get("freeFrom")),
  minOrderFils: formAmount("The smallest order").parse(fd.get("minOrder")) ?? 0,
  returnsNote: short(1_000).parse(fd.get("returnsNote")),
});
export async function startShop(_: FormState, fd: FormData): Promise<FormState> {
  const r = await run(async () => {
    const input = readShop(fd);
    if (fd.get("agree") !== "on") fail("Confirm the last box to continue");
    let user = await getCurrentUser();
    if (user && (await viewer()).demo) fail("The demo has a shop already");
    if (!user) {
      const mail = email.parse(fd.get("loginEmail"));
      const password = z.string({ error: "Choose a password" }).min(8, "Password must be at least 8 characters").parse(fd.get("password"));
      checkPassword(password, mail);
      if (await tooMany("signup", 20)) fail(SLOW_DOWN);
      const [known] = await db.select({ id: users.id }).from(users).where(eq(users.email, mail));
      if (known) fail("There is an account with this email already. Sign in first, then open your shop.");
      const [made] = await db.insert(users).values({ name: input.contactName, email: mail, passwordHash: await bcrypt.hash(password, 12) }).returning({ id: users.id });
      await setSession({ userId: made.id });
      user = { id: made.id, name: input.contactName, email: mail, isPlatformAdmin: false };
    }
    await svc.openShop(user.id, input);
  });
  const from = String(fd.get("from") ?? "").slice(0, 100);
  if (r && "ok" in r && r.ok) redirect(`/sell/products?new=1${/^[\w-]{20,100}$/.test(from) ? `&from=${from}` : ""}`);
  return r;
}
/** The signed-in person's own shop. */
const mine = async () => (await viewer()).shop ?? fail("Open a shop first");

export async function updateShop(_: FormState, fd: FormData): Promise<FormState> {
  return run(async () => ((await svc.saveShop(await mine(), readShop(fd))) ? "Saved. The marketplace checks the new details before your shop opens again." : "Saved"));
}
export async function shopOrder(_: FormState, fd: FormData): Promise<FormState> {
  return run(async () => {
    const shop = await mine();
    const order = id.parse(fd.get("id"));
    const intent = String(fd.get("intent"));
    if (intent === "paid" || intent === "unpaid") return void (await svc.setPaid(shop.id, order, intent === "paid"));
    if (intent === "message") {
      await svc.writeMessage({ by: "shop", shopId: shop.id }, order, message.parse(fd.get("body")));
      return "Sent";
    }
    await svc.moveOrder({ by: "shop", shopId: shop.id }, order, z.enum(ORDER_STATUS).parse(intent), { reason: short(500).parse(fd.get("reason")), promisedOn: formDay("delivery date").parse(fd.get("promisedOn")) });
  });
}
export async function answerReview(_: FormState, fd: FormData): Promise<FormState> {
  return run(async () => svc.replyToReview((await mine()).id, id.parse(fd.get("id")), short(1_000).parse(fd.get("reply"))));
}
export async function saveProduct(_: FormState, fd: FormData): Promise<FormState> {
  const key = fd.get("id") ? id.parse(fd.get("id")) : null;
  let made = "";
  const r = await run(async () => {
    const shop = await mine();
    if (fd.get("intent") === "delete" && key) {
      await svc.removeListing(shop, key);
      made = "gone";
      return;
    }
    const name = need("a name", 300).parse(fd.get("name"));
    const unit = z.string().trim().min(1, "Enter a unit").max(30).parse(fd.get("unit") || "pcs");
    const size = (k: string) => formInt("Size", 1, 100_000).parse(fd.get(k));
    const saved = await svc.saveListing(shop, key, {
      name, unit, code: String(fd.get("code") ?? "").trim().slice(0, 100) || codeFrom(name, unit), brand: short(100).parse(fd.get("brand")), category: need("a category", 100).parse(fd.get("category")), spec: short(500).parse(fd.get("spec")), description: short(2_000).parse(fd.get("description")),
      priceFils: formAmount("The price").parse(fd.get("price")) ?? 0, widthMm: size("width"), depthMm: size("depth"), heightMm: size("height"),
      stock: fd.get("stock") ? formQty("Stock").parse(fd.get("stock")) : null, leadDays: formInt("Days", 0, 365).parse(fd.get("leadDays")) ?? 3, minQty: fd.get("minQty") ? formQty("The smallest order").parse(fd.get("minQty")) : 1, hidden: fd.get("hidden") === "on",
    });
    if (!key) made = saved;
  });
  if (made) redirect(made === "gone" ? "/sell/products" : `/sell/products/${made}?new=1`);
  return r;
}
export async function quickStock(_: FormState, fd: FormData): Promise<FormState> {
  return run(async () => svc.setStock(await mine(), id.parse(fd.get("id")), fd.get("stock") ? formQty("Stock").parse(fd.get("stock")) : null));
}
export async function productPhoto(_: FormState, fd: FormData): Promise<FormState> {
  return run(async () => {
    const shop = await mine();
    const key = id.parse(fd.get("id"));
    if (fd.get("photoId")) return void (await svc.removeListingPhoto(shop, key, id.parse(fd.get("photoId"))));
    const file = fd.get("photo");
    if (!(file instanceof File) || !file.size) return fail("Choose a photo");
    if (file.size > 2_000_000) fail("Photos can be up to 2 MB");
    await svc.addListingPhoto(shop, key, Buffer.from(await file.arrayBuffer()));
    return "Photo added";
  });
}
export async function sendPriceList(_: FormState, fd: FormData): Promise<FormState> {
  return run(async () => {
    const file = fd.get("file");
    if (!(file instanceof File) || !file.size) return fail("Choose a file");
    if (file.size > 5_000_000) fail("Files can be up to 5 MB. Send the list in parts.");
    const r = await svc.importListings(await mine(), await file.text(), formInt("Days", 0, 365).parse(fd.get("leadDays")) ?? 3);
    return `${r.saved.toLocaleString("en-US")} products saved.${r.errors.length ? ` ${r.errors.length} skipped: ${r.errors.slice(0, 3).join(". ")}` : ""}`;
  });
}
/** Fills the shop from what they supply to a studio already, and keeps following it. */
export async function fillShop(_: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get("from") ?? "").slice(0, 100);
  return run(async () => {
    const shop = await mine();
    if (fd.get("intent") === "leave") return void (await leaveFeed(shop, id.parse(fd.get("supplier"))));
    const n = await joinFeed(shop, token, formInt("Your addition", 0, 500).parse(fd.get("uplift")) ?? 0, formInt("Days", 0, 365).parse(fd.get("leadDays")) ?? 3);
    return `${n.toLocaleString("en-US")} products are in your shop, and follow what you confirm`;
  });
}
export async function pricesRight(): Promise<FormState> {
  return run(async () => `${(await stillRight(await mine())).toLocaleString("en-US")} prices confirmed today`);
}
export async function sellCatalogue(_: FormState, fd: FormData): Promise<FormState> {
  return run(async () => `${(await svc.listCatalogue(actorOf(await requireStudio()), await mine(), need("a category").parse(fd.get("category")))).toLocaleString("en-US")} products are in your shop`);
}

// The marketplace's desk ---------------------------------------------------------------

export async function runMarket(_: FormState, fd: FormData): Promise<FormState> {
  return run(async () => {
    const op = (await viewer()).operator ?? fail("Your role can't do that");
    const key = id.parse(fd.get("id"));
    const note = short(500).parse(fd.get("note"));
    const intent = String(fd.get("intent"));
    switch (intent) {
      case "live": case "paused": case "closed": {
        const pct = z.coerce.number({ error: "Enter the commission in percent" }).min(0, "Commission is from 0 to 50%").max(50, "Commission is from 0 to 50%").parse(fd.get("commission"));
        return void (await svc.decideShop(op, key, { status: intent, note, commissionBp: Math.round(pct * 100) }));
      }
      case "payment": return void (await svc.recordPayment(op, key, formAmount("The amount").parse(fd.get("amount")) ?? 0, note));
      case "block": return void (await svc.decideListing(op, key, note ?? fail("Say why, so the shop knows")));
      case "unblock": return void (await svc.decideListing(op, key, null));
      case "hide": case "show": return void (await svc.hideReview(op, key, intent === "hide"));
      case "cancelled": case "returned": return void (await svc.moveOrder({ by: "market", sample: op.sample }, key, intent, { reason: note }));
      default: fail("Something went wrong. Reload the page and try again.");
    }
  });
}
