/**
 * Forms written without a signal, kept in this browser until they can be sent.
 * Each belongs to the person who wrote it: on a shared phone nobody sends another's.
 */
export type KeptKind = "report" | "snag" | "fixed" | "photo" | "answer" | "room" | "receipt";
export type Kept = { id: string; kind: KeptKind; userId: string; /** A second try at the same thing takes the place of the first. */ same: string; label: string; at: number; fields: [string, FormDataEntryValue][]; /** What was written, in words, for when it can't be saved. */ text?: string; error?: string };
export const KEPT_EVENT = "fitwise:kept";

const open = () =>
  new Promise<IDBDatabase>((done, no) => {
    const r = indexedDB.open("fitwise", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kept", { keyPath: "id" });
    r.onsuccess = () => done(r.result);
    r.onerror = () => no(r.error);
  });
async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise((done, no) => {
      const tx = db.transaction("kept", mode);
      const r = work(tx.objectStore("kept"));
      tx.oncomplete = () => done(r.result);
      tx.onerror = tx.onabort = () => no(tx.error);
    });
  } finally {
    db.close();
  }
}
export const listKept = async (userId: string) => ((await run("readonly", (s) => s.getAll())) as Kept[]).filter((k) => k.userId === userId).sort((a, b) => a.at - b.at);
export const dropKept = (id: string) => run("readwrite", (s) => s.delete(id));
/** Something newer arrived, so the older one isn't sent any more. */
export async function dropSame(userId: string, kind: KeptKind, same: string) {
  const old = (await listKept(userId)).filter((k) => k.kind === kind && k.same === same);
  for (const k of old) await dropKept(k.id);
  if (old.length) dispatchEvent(new Event(KEPT_EVENT));
}
export async function keep(k: Kept) {
  for (const old of await listKept(k.userId)) if (old.id !== k.id && old.kind === k.kind && old.same === k.same) await dropKept(old.id);
  await run("readwrite", (s) => s.put(k));
}

/** What is sent. Its age, not its time: a phone's clock can be wrong. */
export function formOf(k: Kept, now: number) {
  const fd = new FormData();
  for (const [name, value] of k.fields) fd.append(name, value);
  fd.set("sendId", k.id);
  fd.set("age", String(Math.max(0, now - k.at)));
  return fd;
}
