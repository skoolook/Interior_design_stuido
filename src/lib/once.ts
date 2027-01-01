import "server-only";
import { sentForms } from "@/db/schema";
import { isId } from "./procurement";
import type { Actor, Tx } from "./procurement-service";

/** A form that may arrive twice, because its answer got lost on the way back. `at` is when it was written. */
export type Sent = { id: string; at: Date };
/** What a form says about itself: its number, and how long ago it was written. */
export const sentOf = (fd: FormData): Sent | null => (fd.get("sendId") ? { id: String(fd.get("sendId")), at: new Date(Date.now() - (Number(fd.get("age")) || 0)) } : null);
/** True the first time. Same transaction as the work, so a failed one can be sent again. */
export async function first(tx: Tx, actor: Actor, sent?: Sent | null) {
  if (!sent || !isId(sent.id)) return true;
  return (await tx.insert(sentForms).values({ id: sent.id, studioId: actor.studioId }).onConflictDoNothing().returning({ id: sentForms.id })).length > 0;
}
