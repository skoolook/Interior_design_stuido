import "server-only";
import { gt } from "drizzle-orm";
import { db } from "@/db";
import { studios } from "@/db/schema";
import { UNFINISHED } from "./demo-account";

/**
 * Does background work for every studio, one after another. A fault in one doesn't stop the others.
 * A studio that is being rebuilt (see demo.ts) is left out, and a rebuild waits for the work that has begun:
 * otherwise the two delete and change the same rows, and the database stops one of them.
 */
export async function eachStudio(failed: string, work: (studioId: string) => Promise<unknown>) {
  const finished = gt(studios.createdAt, UNFINISHED);
  for (const { id } of await db.select({ id: studios.id }).from(studios).where(finished)) {
    const line = await db.$client.reserve();
    try {
      if (!(await line`select pg_try_advisory_lock_shared(hashtext(${id})) as mine`)[0].mine) continue;
      try {
        // The rebuild may have begun, or stopped halfway, since the list was made.
        if ((await line`select 1 from studios where id = ${id} and created_at > ${UNFINISHED.toISOString()}`).length) await work(id);
      } finally {
        await line`select pg_advisory_unlock_shared(hashtext(${id}))`;
      }
    } catch (e) {
      console.error(`${failed} for a studio:`, e instanceof Error ? e.message : e);
    } finally {
      line.release();
    }
  }
}
