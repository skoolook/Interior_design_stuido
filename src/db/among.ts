import { inArray as list, sql, type Column, type SQL } from "drizzle-orm";
import { PgUUID } from "drizzle-orm/pg-core";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * The same as drizzle's `inArray`, but a long list of ids goes to the database as one value instead of thousands.
 * That is much quicker, and it has no limit: PostgreSQL refuses a question with more than 65,535 values in it.
 */
export const inArray = ((column: Column, values: unknown) =>
  column instanceof PgUUID && Array.isArray(values) && values.length > 20 && values.every((v) => typeof v === "string" && ID.test(v))
    ? (sql`${column} = any(${`{${values.join(",")}}`}::uuid[])` as SQL)
    : list(column, values as unknown[])) as typeof list;
