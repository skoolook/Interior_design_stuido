import "server-only";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { studioSettings } from "@/db/schema";
import { getStudioSettings } from "./lead-data";
import { journal, type Period } from "./ledger";
import { spentBills } from "./expense-service";
import { addDays, today } from "./procurement";
import { auditBills } from "./procurement-service";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (v: string | null): v is string => !!v && DAY.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

/** The period asked for, or the last 90 days. Null if the dates make no sense. */
export function readPeriod(params: URLSearchParams): Period | null {
  const to = params.get("to") || today();
  const from = params.get("from") || (isDay(to) ? addDays(to, -90) : "");
  return isDay(from) && isDay(to) && from <= to ? { from, to } : null;
}

export async function getJournal(studioId: string, period: Period) {
  const [bills, spent, settings] = await Promise.all([auditBills(db, studioId), spentBills(studioId), getStudioSettings(studioId)]);
  return journal([...bills, ...spent], settings, period);
}

export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** The studio an accounts key belongs to. */
export async function studioByKey(key: string) {
  if (key.length < 20) return null;
  const [row] = await db
    .select({ studioId: studioSettings.studioId })
    .from(studioSettings)
    .where(eq(studioSettings.accountsKeyHash, hashKey(key)));
  return row?.studioId ?? null;
}
