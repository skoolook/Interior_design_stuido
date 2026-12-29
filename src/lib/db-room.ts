/** What this needs of a connection, so that a migration and the app can both use it. */
type Ask = (text: string) => PromiseLike<unknown>;

const LOGS = "select coalesce(sum(size), 0)::text as n from pg_ls_waldir()";

/** The room that write-ahead logs take, in bytes. */
export const logRoom = async (ask: Ask) => Number(((await ask(LOGS)) as { n: string }[])[0].n);

/**
 * Gives the room of old write-ahead logs back. On a small disk they can fill it.
 * Postgres expects as much writing as last time, and forgets that a little with each checkpoint.
 */
export async function drainLogs(ask: Ask, keep = 100e6) {
  for (let n = 0; n < 40 && (await logRoom(ask)) > keep; n++) {
    await ask("checkpoint");
    await ask("select pg_switch_wal()");
  }
}
