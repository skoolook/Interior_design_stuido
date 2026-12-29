/**
 * Keeps the server standing when far more people come than it can serve at once. Every page that is being made
 * holds memory. Without a limit, a crowd fills the memory, the server stops, and everybody is thrown out.
 *
 * So a fixed number of pages is made at a time and the rest wait a moment. Only when the line itself is long
 * is anybody turned away, and then with a page that tries again by itself. Saving is never turned away.
 */
import http from "node:http";

const usual = (name: string, n: number) => { const v = Number(process.env[name]); return Number.isInteger(v) && v > 0 ? v : n; };

type Waiting = { go: () => void; no: () => void; timer?: ReturnType<typeof setTimeout>; };
export class Line {
  private busy = 0;
  private waiting: Waiting[] = [];
  constructor(readonly atOnce: number, readonly most: number, readonly patience: number) {}
  /** Calls `go` when it is this one's turn. `sure` waits however long it takes; the others give up in time. */
  enter(go: () => void, no: () => void, sure = false) {
    if (this.busy < this.atOnce) { this.busy++; go(); return; }
    if (!sure && this.waiting.length >= this.most) { no(); return; }
    const me: Waiting = { go, no };
    if (!sure) me.timer = setTimeout(() => { if (this.forget(me)) no(); }, this.patience);
    this.waiting.push(me);
    return () => this.forget(me);
  }
  private forget(me: Waiting) {
    clearTimeout(me.timer);
    const at = this.waiting.indexOf(me);
    if (at >= 0) this.waiting.splice(at, 1);
    return at >= 0;
  }
  /** One is ready: the next in line goes. */
  leave() {
    const next = this.waiting.shift();
    if (!next) { this.busy--; return; }
    clearTimeout(next.timer);
    next.go();
  }
  get state() { return { busy: this.busy, waiting: this.waiting.length }; }
}

const BUSY = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="refresh" content="6"><title>One moment</title>
<body style="font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;padding:1rem;text-align:center;color:#171717;background:#fafafa"><main><h1 style="font-size:1.25rem">Many people are using Fitwise right now</h1><p>This page opens by itself in a few seconds. Nothing you saved is lost.</p><p lang="ar" dir="rtl">عدد كبير من الأشخاص يستخدمون Fitwise الآن. ستفتح هذه الصفحة وحدها خلال ثوانٍ، ولم يُفقد شيء مما حفظته.</p></main></body></html>`;

/** Files cost nothing, and the health check has to answer above all when it is busy. */
export const passes = (method: string | undefined, url: string | undefined) => (method !== "GET" && method !== "HEAD") || !url || url.startsWith("/_next/") || url === "/api/health" || /^\/[^?]*\.(?:ico|png|svg|webp|jpg|js|css|woff2?|txt|webmanifest)(?:\?|$)/.test(url);

let on = false;
/** Puts the line in front of the whole server, whichever way it was started. */
export function keepStanding() {
  if (on) return;
  on = true;
  const line = new Line(usual("PAGES_AT_ONCE", 16), usual("PAGES_WAITING", 200), 12_000);
  const emit = http.Server.prototype.emit;
  http.Server.prototype.emit = function (this: http.Server, event: string | symbol, ...args: unknown[]) {
    const all = [event, ...args] as Parameters<typeof emit>;
    if (event !== "request") return emit.apply(this, all);
    const [req, res] = args as [http.IncomingMessage, http.ServerResponse];
    if (passes(req.method, req.url)) return emit.apply(this, all);
    // A page that is open already asks for its parts. "No" would make the browser load it afresh, and what is typed would be gone.
    const open = req.headers.rsc !== undefined;
    let inside = false, over = false;
    const quit = line.enter(
      () => {
        inside = true;
        if (over) return line.leave();
        emit.apply(this, all);
      },
      () => {
        if (res.headersSent || res.destroyed) return;
        const api = req.url!.startsWith("/api/");
        res.writeHead(503, { "Content-Type": api ? "application/json" : "text/html; charset=utf-8", "Retry-After": "6", "Cache-Control": "no-store" });
        res.end(api ? '{"busy":true}' : BUSY);
      },
      open,
    );
    // Once, whether the page was sent or the person went away.
    const end = () => {
      if (over) return;
      over = true;
      if (inside) line.leave();
      else quit?.();
    };
    res.once("finish", end);
    res.once("close", end);
    return true;
  } as typeof emit;
}
