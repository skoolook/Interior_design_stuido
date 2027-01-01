/**
 * Starts the app so that it stays inside the memory it has been given. Node otherwise plans for the whole
 * machine, takes more than the hosting allows, and is stopped without warning.
 */
import { spawn } from "node:child_process";
import { totalmem } from "node:os";

const given = process.constrainedMemory?.() ?? 0, total = totalmem();
const mb = Math.floor((given > 0 && given < total ? given : total) / 1_048_576);
// The rest is for what lives outside the heap: the program itself, pages on their way out and pictures.
const heap = Math.max(256, Math.min(Math.floor(mb * 0.55), 4096));
const own = process.env.NODE_OPTIONS ?? "";
const options = /max[-_]old[-_]space/.test(own) ? own : `${own} --max-old-space-size=${heap}`.trim();
console.log(`Memory ${mb} MB, ${options}`);

const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", ...process.argv.slice(2)], { stdio: "inherit", env: { ...process.env, NODE_OPTIONS: options } });
for (const sign of ["SIGTERM", "SIGINT"]) process.on(sign, () => app.kill(sign));
app.on("exit", (code, sign) => process.exit(code ?? (sign === "SIGTERM" || sign === "SIGINT" ? 0 : 1)));
