import { sql } from "drizzle-orm";
import { db } from "@/db";

export const dynamic = "force-dynamic";

/** For uptime checks: 200 when the app can reach its database, 503 when it can't. */
export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true });
  } catch (e) {
    console.error("Health check failed", e);
    return Response.json({ ok: false }, { status: 503 });
  }
}
