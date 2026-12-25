import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/**
 * Gives space back on a small disk before anything new is written: indexes that a
 * stopped rebuild left half made, and write-ahead logs kept after one large import.
 */
async function tidy(sql: postgres.Sql) {
  const half = await sql<{ name: string }[]>`select i.indexrelid::regclass::text as name from pg_index i join pg_class c on c.oid = i.indexrelid join pg_namespace n on n.oid = c.relnamespace where not i.indisvalid and n.nspname = 'public' and c.relname ~ '_cc(new|old)[0-9]*$'`;
  for (const { name } of half) await sql.unsafe(`drop index if exists ${name}`);
  const logs = async () => Number((await sql<{ n: string }[]>`select coalesce(sum(size), 0) as n from pg_ls_waldir()`)[0].n);
  const before = await logs();
  // Postgres expects as much writing as last time, and forgets that a little with each checkpoint.
  const drain = async () => {
    for (let n = 0; n < 40 && (await logs()) > 100e6; n++) {
      await sql`checkpoint`;
      await sql`select pg_switch_wal()`;
    }
  };
  await drain();
  // The library used to be replaced every day, and its indexes kept the room of the old ones.
  const loose = await sql<{ name: string }[]>`select i.indexrelid::regclass::text as name from pg_index i join pg_class t on t.oid = i.indrelid where t.oid = to_regclass('public.products') and t.reltuples > 5000 and pg_indexes_size(t.oid) / t.reltuples > 1800 order by pg_relation_size(i.indexrelid)`;
  for (const { name } of loose) {
    await sql.unsafe(`reindex index ${name}`);
    await drain();
  }
  if (!half.length && !loose.length && before < 150e6) return;
  console.log(`Tidied: ${half.length} half-made indexes, ${loose.length} packed, logs from ${Math.round(before / 1e6)} to ${Math.round((await logs()) / 1e6)} MB`);
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = postgres(url, { max: 1 });
  await tidy(sql).catch((err) => console.error("The database was not tidied:", err));
  await migrate(drizzle(sql), { migrationsFolder: "./drizzle" });
  await sql.end();
  console.log("Database migrations applied");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
