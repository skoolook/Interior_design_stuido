/**
 * One file with everything a studio has, and a way back. The file is lines of
 * JSON, packed: a heading, one line per row, and a signature made with the
 * app's own secret, so only files this app wrote can be read back. A restore
 * always makes a new studio and never touches one that exists.
 */
import "server-only";
import { createHmac, hkdfSync, randomUUID, timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { PassThrough, Readable } from "node:stream";
import { createGunzip, createGzip } from "node:zlib";
import { and, eq, getTableName, is, ne, sql, type SQL } from "drizzle-orm";
import { inArray } from "@/db/among";
import { PgTable, getTableConfig } from "drizzle-orm/pg-core";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { memberships, studios } from "@/db/schema";
import { onBackup } from "./automation-service";
import { ProcurementError, fail, newToken, type Actor, type Tx } from "./procurement-service";
import { can } from "./roles";

const APP = "fitwise-backup";
const VERSION = 1;
export const MAX_BACKUP_BYTES = 300 * 1024 * 1024;
const MAX_STUDIOS = 10;

// What goes in ------------------------------------------------------------------------

const TABLES = new Map((Object.values(schema) as unknown[]).filter((t): t is PgTable => is(t, PgTable)).map((t) => [getTableName(t), t]));
/** Not part of a studio, or worth nothing in a copy. Every other table must be reachable from the studio: a test checks it. */
const LEFT_OUT = new Set(["users", "assistant_use", "login_attempts", "password_links", "sent_forms", "invitations", "notifications", "push_devices", "shops", "listings", "listing_photos", "market_orders", "market_order_lines", "market_events", "market_reviews", "commission_payments", "shop_feeds", "listing_prices"]);
/** Rows that can hold a whole file go one at a time. */
const HEAVY = new Set(["design_files", "po_files", "photos", "site_photos", "survey_photos", "gate_papers"]);

type Link = { column: string; to: string; required: boolean };
const linksOf = (name: string): Link[] =>
  getTableConfig(TABLES.get(name)!).foreignKeys.map((k) => {
    const r = k.reference();
    return { column: r.columns[0].name, to: getTableName(r.foreignTable), required: r.columns[0].notNull };
  });
const columnsOf = (name: string) => getTableConfig(TABLES.get(name)!).columns.filter((c) => !c.generated).map((c) => c.name);

/** Every table of a studio, parents first, with how its rows are found. */
export function backupTables(): { name: string; where: (studioId: string) => SQL }[] {
  const out: { name: string; where: (studioId: string) => SQL }[] = [{ name: "studios", where: (id) => sql`id = ${id}` }];
  let left = [...TABLES.keys()].filter((n) => n !== "studios" && !LEFT_OUT.has(n));
  while (left.length) {
    const ready = left.filter((n) => linksOf(n).every((l) => l.to === n || LEFT_OUT.has(l.to) || out.some((o) => o.name === l.to)));
    if (!ready.length) throw new Error(`Backup can't order: ${left.join(", ")}`);
    for (const name of ready) {
      if (columnsOf(name).includes("studio_id")) out.push({ name, where: (id) => sql`studio_id = ${id}` });
      else {
        const up = linksOf(name).map((l) => ({ l, parent: out.find((o) => o.name === l.to) })).find((x) => x.l.required && x.parent);
        if (!up) throw new Error(`Backup can't reach the table ${name}`);
        out.push({ name, where: (id) => sql`${sql.identifier(up.l.column)} in (select id from ${sql.identifier(up.l.to)} where ${up.parent!.where(id)})` });
      }
    }
    left = left.filter((n) => !ready.includes(n));
  }
  return out;
}

const signer = () => {
  const secret = process.env.SESSION_PASSWORD;
  if (!secret || secret.length < 32) throw new Error("SESSION_PASSWORD must be at least 32 characters");
  return createHmac("sha256", Buffer.from(hkdfSync("sha256", secret, "", APP, 32)));
};

// Writing -------------------------------------------------------------------------------

let running = 0;
/** Everything the studio has, as it was at one moment, as a stream that is never held in memory. */
export function backupStream(actor: Actor): Readable {
  if (!can(actor.role, "manage_settings")) fail("Your role can't do that");
  if (running >= 2) fail("Other backups are being made. Try again in a minute.");
  running++;
  const out = new PassThrough();
  const mac = signer();
  // Lines go out in blocks: packing them one by one takes many times as long.
  let waiting: string[] = [], size = 0;
  const write = async (line: string) => {
    waiting.push(line, "\n");
    size += line.length;
    if (size > 128 * 1024) await flush();
  };
  const flush = async () => {
    if (out.destroyed) throw new Error("The download was stopped");
    const bytes = Buffer.from(waiting.join(""));
    waiting = [];
    size = 0;
    mac.update(bytes);
    if (!out.write(bytes)) await once(out, "drain", { signal: AbortSignal.any([gone.signal, AbortSignal.timeout(120_000)]) });
  };
  // Someone who closes the page must not keep a database connection busy.
  const gone = new AbortController();
  out.once("close", () => !out.writableEnded && gone.abort());
  db.transaction(
    async (tx) => {
      let rows = 0;
      await write(JSON.stringify({ app: APP, version: VERSION, at: new Date().toISOString() }));
      for (const u of await tx.execute<{ id: string; name: string; email: string; role: string }>(sql`select u.id, u.name, u.email, m.role from users u join memberships m on m.user_id = u.id where m.studio_id = ${actor.studioId} order by u.email`)) await write(`["users",${JSON.stringify(u)}]`);
      for (const { name, where } of backupTables()) {
        const table = sql.identifier(name);
        const keyed = columnsOf(name).includes("id");
        const size = HEAVY.has(name) ? 1 : 1_000;
        for (let last: string | null = null; ; ) {
          const page: { id?: string; r: string }[] = await tx.execute<{ id?: string; r: string }>(
            keyed
              ? sql`select id, row_to_json(t)::text as r from ${table} t where ${where(actor.studioId)}${last ? sql` and id > ${last}` : sql``} order by id limit ${size}`
              : sql`select row_to_json(t)::text as r from ${table} t where ${where(actor.studioId)}`,
          );
          for (const p of page) await write(`["${name}",${p.r}]`);
          rows += page.length;
          if (!keyed || page.length < size) break;
          last = page.at(-1)!.id!;
        }
      }
      await flush();
      out.end(JSON.stringify({ rows, mac: mac.digest("hex") }) + "\n");
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  )
    .catch((err) => out.destroy(err instanceof Error ? err : new Error(String(err))))
    .finally(() => running--);
  const packed = createGzip({ level: 5 });
  out.on("error", (err) => packed.destroy(err));
  packed.on("close", () => out.destroy());
  // Only a copy that was read to its end counts.
  packed.on("end", () => onBackup(actor.studioId).catch((err) => console.error("Backup date not saved:", err)));
  return out.pipe(packed);
}

// Reading back ----------------------------------------------------------------------------

const BAD = "This isn't a complete Fitwise backup, or it was changed after it was made.";
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
type Person = { id: string; name: string; email: string; role: string };

async function* linesOf(path: string) {
  const file = createReadStream(path);
  const raw = createGunzip();
  file.on("error", (e) => raw.destroy(e));
  try {
    for await (const line of createInterface({ input: file.pipe(raw), crlfDelay: Infinity })) yield line;
  } finally {
    file.destroy();
    raw.destroy();
  }
}

/** Checks the signature over the whole file before a single row is used. */
async function readThrough(path: string) {
  const mac = signer();
  const people: Person[] = [];
  const ids: string[] = [];
  let [n, end] = [0, null as { rows: number; mac: string } | null];
  let made = "";
  try {
    for await (const line of linesOf(path)) {
      if (end) fail(BAD);
      if (n === 0) {
        const head = JSON.parse(line);
        if (head.app !== APP) fail(BAD);
        if (head.version > VERSION) fail("This backup is from a newer version of Fitwise");
        made = String(head.at);
      } else if (line.startsWith("{")) {
        end = JSON.parse(line);
        continue;
      } else if (line.startsWith('["users",')) people.push(JSON.parse(line)[1]);
      else {
        const id = /^\["[a-z_]+",\{"id":"([0-9a-f-]{36})"/.exec(line)?.[1];
        if (id) ids.push(id);
      }
      mac.update(line).update("\n");
      n++;
    }
  } catch (err) {
    if (err instanceof ProcurementError) throw err;
    fail(BAD);
  }
  const own = mac.digest();
  const theirs = Buffer.from(String(end?.mac ?? ""), "hex");
  if (!end || theirs.length !== own.length || !timingSafeEqual(own, theirs)) fail(BAD);
  return { people, ids, made };
}

/** Puts a backup into a new studio of the person who asks. Returns who from the old team isn't in it. */
export async function restoreBackup(user: { id: string }, path: string): Promise<{ studioId: string; name: string; rows: number; missing: { name: string; email: string }[] }> {
  const mine = await db.select({ id: memberships.studioId }).from(memberships).where(and(eq(memberships.userId, user.id), eq(memberships.role, "owner")));
  if (mine.length >= MAX_STUDIOS) fail(`You already own ${MAX_STUDIOS} studios`);
  const { people, ids, made } = await readThrough(path);

  // Everything gets a new id, so the copy can stand beside the original.
  const fresh = new Map(ids.map((id) => [id, randomUUID() as string]));
  // Only people who already work with this owner join by themselves. Anyone else has to be invited.
  const known = mine.length ? await db.selectDistinct({ id: schema.users.id, email: schema.users.email }).from(schema.users).innerJoin(memberships, eq(memberships.userId, schema.users.id)).where(inArray(memberships.studioId, mine.map((m) => m.id))) : [];
  const [me] = await db.select({ id: schema.users.id, email: schema.users.email }).from(schema.users).where(eq(schema.users.id, user.id));
  const here = new Map([...known, me].map((k) => [k.email.toLowerCase(), k.id]));
  const team = people.map((p) => ({ ...p, now: here.get(p.email.toLowerCase()) ?? null }));
  const users = new Map(team.flatMap((p) => (p.now ? [[p.id, p.now]] : [])));

  const tables = new Map(backupTables().map((t) => [t.name, { links: linksOf(t.name), columns: new Set(columnsOf(t.name)) }]));
  return db.transaction(async (tx) => {
    let [studioId, name, rows] = ["", "", 0];
    let [table, batch] = ["", [] as Record<string, unknown>[]];
    const flush = async () => {
      if (batch.length) rows += await insertRows(tx, table, batch, tables.get(table)!);
      batch = [];
    };
    for await (const line of linesOf(path)) {
      const t = /^\["([a-z_]+)",/.exec(line)?.[1];
      // A table that no longer exists is left behind. Memberships follow below.
      if (!t || t === "memberships" || !tables.has(t)) continue;
      if (t !== table) {
        await flush();
        table = t;
      }
      const row = JSON.parse(line.replace(UUID, (id) => fresh.get(id) ?? users.get(id) ?? id))[1] as Record<string, unknown>;
      if (t === "studios") {
        [studioId, name] = [String(row.id), `${String(row.name).slice(0, 80)} (copy of ${made.slice(0, 10)})`];
        row.name = name;
      }
      if (t === "studio_settings") row.accounts_key_hash = null;
      batch.push(row);
      if (batch.length >= (HEAVY.has(t) ? 1 : 500)) await flush();
      // The team comes first, because leads and tasks point at it.
      if (t === "studios") {
        await flush();
        const joined = new Map(team.flatMap((p) => (p.now ? [[p.now, p.role]] : [])));
        joined.set(user.id, "owner");
        for (const [userId, role] of joined) await tx.insert(memberships).values({ studioId, userId, role: role as schema.Role });
      }
    }
    await flush();
    if (!studioId) fail(BAD);
    await tx.update(studios).set({ createdAt: new Date() }).where(eq(studios.id, studioId));
    // The file it came from is its latest copy.
    await tx.insert(schema.studioSettings).values({ studioId, backedUpAt: new Date(made) }).onConflictDoUpdate({ target: schema.studioSettings.studioId, set: { backedUpAt: new Date(made) } });
    return { studioId, name, rows, missing: team.filter((p) => !p.now).map(({ name, email }) => ({ name, email })) };
  });
}

const UUID_ONLY = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const TOKENS = ["token", "visit_token", "job_token", "enquiry_token", "wa_id"];
async function insertRows(tx: Tx, name: string, batch: Record<string, unknown>[], t: { links: Link[]; columns: Set<string> }) {
  const table = sql.identifier(name);
  let rows = batch;
  // People and marketplace products aren't in the file, so what points at one that isn't here lets go.
  for (const l of t.links.filter((x) => LEFT_OUT.has(x.to))) {
    const wanted = [...new Set(rows.map((r) => r[l.column]).filter((v): v is string => typeof v === "string"))];
    if (!wanted.length) continue;
    const found = new Set((l.to === "users" ? await tx.execute<{ id: string }>(sql`select m.user_id as id from memberships m where m.studio_id = ${batch[0].studio_id ?? null} and m.user_id in ${wanted}`) : await tx.execute<{ id: string }>(sql`select id from ${sql.identifier(l.to)} where id in ${wanted}`)).map((x) => x.id));
    rows = rows.flatMap((r) => (r[l.column] == null || found.has(String(r[l.column])) ? [r] : l.required ? [] : [{ ...r, [l.column]: null }]));
  }
  // A link that clients or suppliers hold keeps working, unless the original studio still answers it.
  for (const c of TOKENS.filter((x) => t.columns.has(x))) {
    const wanted = rows.map((r) => r[c]).filter((v): v is string => typeof v === "string");
    if (!wanted.length) continue;
    const used = new Set((await tx.execute<{ v: string }>(sql`select ${sql.identifier(c)} as v from ${table} where ${sql.identifier(c)} in ${wanted}`)).map((x) => x.v));
    rows = rows.map((r) => (used.has(String(r[c])) ? { ...r, [c]: UUID_ONLY.test(String(r[c])) ? randomUUID() : newToken() } : r));
  }
  if (!rows.length) return 0;
  const columns = sql.join(Object.keys(rows[0]).filter((c) => t.columns.has(c)).map((c) => sql.identifier(c)), sql`, `);
  await tx.execute(sql`insert into ${table} (${columns}) select ${columns} from json_populate_recordset(null::${table}, ${JSON.stringify(rows)}::text::json)`);
  return rows.length;
}

/** Removes a studio for good. Only with a fresh copy saved, its name typed, and another studio to go on with. */
export async function deleteStudio(actor: Actor, typed: string): Promise<{ next: string }> {
  if (actor.role !== "owner") fail("Only the owner can delete a studio");
  return db.transaction(async (tx) => {
    const [s] = await tx.select({ name: studios.name, at: schema.studioSettings.backedUpAt }).from(studios).leftJoin(schema.studioSettings, eq(schema.studioSettings.studioId, studios.id)).where(eq(studios.id, actor.studioId));
    if (!s || typed.trim() !== s.name.trim()) fail("Type the studio's name exactly as it is written above");
    if (!s.at || s.at.getTime() < Date.now() - 86_400_000) fail("Download a backup of this studio first. It has to be from the last 24 hours.");
    const [next] = await tx.select({ id: memberships.studioId }).from(memberships).where(and(eq(memberships.userId, actor.userId), ne(memberships.studioId, actor.studioId))).limit(1);
    if (!next) fail("This is your only studio, so it can't be deleted");
    await tx.delete(studios).where(eq(studios.id, actor.studioId));
    return { next: next.id };
  });
}
