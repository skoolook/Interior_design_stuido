/** Room for photos and files. They live in the database, so one busy studio must not fill it for everyone. */
import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { fail, type Tx } from "./procurement-service";

const MB = 1024 * 1024;
const limit = (name: string, usual: number) => { const v = Number(process.env[name]); return (Number.isFinite(v) && v > 0 ? v : usual) * MB; };
/** What one studio may keep, and what the whole database may hold before uploads stop. */
export const studioLimit = () => limit("STUDIO_STORAGE_MB", 1_024);
export const totalLimit = () => limit("TOTAL_STORAGE_MB", 20_480);

const TABLES = { "Site photos": "site_photos", "Survey photos": "survey_photos", "Design files": "design_files", "Order files": "po_files", "Product photos": "photos", "Gate papers": "gate_papers" } as const;
const sizes = (studioId: string) => sql.join(Object.entries(TABLES).map(([label, t]) => sql`select ${label}::text as label, coalesce(sum(octet_length(data)), 0)::float8 as bytes from ${sql.identifier(t)} where studio_id = ${studioId}`), sql` union all `);
/** octet_length reads the stored length, not the file. */
export async function storageOf(studioId: string, tx: Tx | typeof db = db) {
  const parts = await tx.execute<{ label: string; bytes: number }>(sizes(studioId));
  return { parts: [...parts].map((p) => ({ label: p.label, bytes: Number(p.bytes) })), used: parts.reduce((s, p) => s + Number(p.bytes), 0), limit: studioLimit() };
}
/** What the ready library takes, with its indexes. */
export const LIBRARY_BYTES = 60 * MB, PRODUCT_BYTES = 2_048;
/** Call before keeping a file. `studioId` null is for the marketplace, which belongs to nobody. */
export async function roomFor(tx: Tx | typeof db, studioId: string | null, bytes: number) {
  const [{ size }] = await tx.execute<{ size: string }>(sql`select pg_database_size(current_database())::text as size`);
  if (Number(size) + bytes > totalLimit()) fail("Uploads are paused because the storage is full. Everything else still works. Please tell the studio owner.");
  if (!studioId) return;
  // One at a time, so two phones can't both take the last free space.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`storage:${studioId}`}))`);
  const { used, limit: most } = await storageOf(studioId, tx);
  if (used + bytes > most) fail(`Your studio has used its ${Math.round(most / MB).toLocaleString("en-US")} MB for photos and files. Remove old ones first.`);
}
