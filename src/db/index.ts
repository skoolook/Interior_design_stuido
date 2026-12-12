import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { pg?: ReturnType<typeof postgres> };

// postgres() connects lazily, so importing this during `next build` without a
// database is safe; queries fail at request time if DATABASE_URL is wrong.
const sql =
  globalForDb.pg ??
  postgres(process.env.DATABASE_URL ?? "postgres://localhost:5432/fitwise", { max: 10 });
if (process.env.NODE_ENV !== "production") globalForDb.pg = sql;

export const db = drizzle({ client: sql, schema });
