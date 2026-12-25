/** Notifications on a phone or computer, also when Fitwise is closed (RFC 8291 and 8292). The browser's maker only carries sealed text it can't read. */
import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from "node:crypto";

export type Device = { endpoint: string; p256dh: string; auth: string };
export type Push = { title: string; body?: string; href: string; tag: string };
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64url");
const un64 = (s: string) => Buffer.from(s, "base64url");

/** Only the push services of the browsers. Anything else could make the server call an address someone chose. */
export function realEndpoint(url: string) {
  if (!URL.canParse(url) || url.length > 1000) return false;
  const u = new URL(url);
  return u.protocol === "https:" && !u.port && !u.username && /^(fcm\.googleapis\.com|jmt17\.google\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com)$/.test(u.hostname);
}
export const realKeys = (d: Pick<Device, "p256dh" | "auth">) => un64(d.p256dh).length === 65 && un64(d.p256dh)[0] === 4 && un64(d.auth).length === 16;

/** This server's name towards the push services. It comes from the session secret, so there is no extra key to keep. */
let own: { pub: Buffer; priv: Buffer } | undefined;
function keys() {
  if (own) return own;
  const secret = process.env.SESSION_PASSWORD;
  if (!secret || secret.length < 32) throw new Error("SESSION_PASSWORD must be at least 32 characters");
  const e = createECDH("prime256v1");
  e.setPrivateKey(Buffer.from(hkdfSync("sha256", secret, "fitwise", "web push identity", 32)));
  const priv = Buffer.alloc(32);
  e.getPrivateKey().copy(priv, 32 - e.getPrivateKey().length);
  return (own = { pub: e.getPublicKey(), priv });
}
export const publicKey = () => b64(keys().pub);

export function seal(text: string, to: Pick<Device, "p256dh" | "auth">, fixed?: { priv: Buffer; salt: Buffer }) {
  const e = createECDH("prime256v1");
  if (fixed) e.setPrivateKey(fixed.priv); else e.generateKeys();
  const salt = fixed?.salt ?? randomBytes(16), mine = e.getPublicKey(), theirs = un64(to.p256dh);
  const ikm = Buffer.from(hkdfSync("sha256", e.computeSecret(theirs), un64(to.auth), Buffer.concat([Buffer.from("WebPush: info\0"), theirs, mine]), 32));
  const key = Buffer.from(hkdfSync("sha256", ikm, salt, "Content-Encoding: aes128gcm\0", 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, "Content-Encoding: nonce\0", 12));
  const c = createCipheriv("aes-128-gcm", key, nonce);
  const body = Buffer.concat([c.update(text, "utf8"), c.update(Buffer.from([2])), c.final(), c.getAuthTag()]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(4096);
  return Buffer.concat([salt, size, Buffer.from([mine.length]), mine, body]);
}
export function vapid(endpoint: string, now = Date.now()) {
  const { pub, priv } = keys();
  const key = createPrivateKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33)), d: b64(priv) } });
  const part = (o: object) => b64(Buffer.from(JSON.stringify(o)));
  const text = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: `https://${process.env.RAILWAY_PUBLIC_DOMAIN ?? "fitwise.example"}` })}`;
  return `vapid t=${text}.${b64(sign("sha256", Buffer.from(text), { key, dsaEncoding: "ieee-p1363" }))}, k=${b64(pub)}`;
}
/** "gone" means the person switched it off or deleted the browser: the device can be forgotten. */
export async function send(d: Device, p: Push, call: typeof fetch = fetch): Promise<"sent" | "gone" | "failed"> {
  if (!realEndpoint(d.endpoint)) return "gone";
  try {
    const r = await call(d.endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
      headers: { authorization: vapid(d.endpoint), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "14400", urgency: "high" },
      body: new Uint8Array(seal(JSON.stringify({ ...p, title: p.title.slice(0, 200), body: p.body?.slice(0, 400) }), d)),
    });
    return r.ok ? "sent" : r.status === 404 || r.status === 410 ? "gone" : "failed";
  } catch {
    return "failed";
  }
}
