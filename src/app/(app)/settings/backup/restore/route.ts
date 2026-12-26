import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import type { ReadableStream as WebStream } from "node:stream/web";
import { pipeline } from "node:stream/promises";
import { requireStudio } from "@/lib/auth";
import { MAX_BACKUP_BYTES, restoreBackup } from "@/lib/backup-service";
import { DEMO_LIMIT, isDemo } from "@/lib/demo-account";
import { ProcurementError } from "@/lib/procurement-service";
import { can } from "@/lib/roles";
import { setSession } from "@/lib/session";

let busy = false;

/** The file is the whole body, so it goes straight to disk and never sits in memory. */
export async function POST(req: Request) {
  const ctx = await requireStudio();
  const no = (error: string, status = 400) => Response.json({ error }, { status });
  if (!can(ctx.role, "manage_settings")) return no("Your role can't do that", 403);
  if (isDemo(ctx.user.email)) return no(DEMO_LIMIT, 403);
  if (!req.body) return no("Choose a backup file");
  if (busy) return no("Another backup is being restored. Try again in a minute.", 429);
  busy = true;
  const dir = await mkdtemp(join(tmpdir(), "fitwise-"));
  try {
    const path = join(dir, "backup");
    let size = 0;
    const limit = new Transform({ transform: (chunk, _, done) => ((size += chunk.length) > MAX_BACKUP_BYTES ? done(new ProcurementError("Backups can be up to 300 MB")) : done(null, chunk)) });
    await pipeline(Readable.fromWeb(req.body as WebStream), limit, createWriteStream(path));
    const made = await restoreBackup(ctx.user, path);
    await setSession({ userId: ctx.user.id, studioId: made.studioId });
    return Response.json(made);
  } catch (err) {
    if (err instanceof ProcurementError) return no(err.message);
    console.error("Restore failed:", err);
    return no("The backup couldn't be restored. Nothing was changed.", 500);
  } finally {
    busy = false;
    await rm(dir, { recursive: true, force: true });
  }
}
