/** The six numbers of an authenticator app (RFC 6238: SHA-1, 30 seconds). No database, so it can be unit-tested. */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP = 30;
export const newSecret = () => Array.from(randomBytes(32), (b) => ABC[b % 32]).join("");
function bytesOf(secret: string) {
  let bits = "";
  for (const c of secret) bits += ABC.indexOf(c).toString(2).padStart(5, "0");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
}
export const stepAt = (ms: number) => Math.floor(ms / 1000 / STEP);
export function codeAt(secret: string, step: number) {
  const count = Buffer.alloc(8);
  count.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", bytesOf(secret)).update(count).digest(), at = h[19] & 15;
  return String((h.readUInt32BE(at) & 0x7fffffff) % 1e6).padStart(6, "0");
}
/** The step a code belongs to, or null. Phones run a little early or late, so the neighbours count too. A step that was used is over. */
export function matchCode(secret: string, code: string, used: number, ms = Date.now()) {
  const typed = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(typed)) return null;
  const now = stepAt(ms);
  return [now, now - 1, now + 1].find((s) => s > used && timingSafeEqual(Buffer.from(codeAt(secret, s)), Buffer.from(typed))) ?? null;
}
export const otpLink = (secret: string, email: string) => `otpauth://totp/Fitwise:${encodeURIComponent(email)}?secret=${secret}&issuer=Fitwise`;
