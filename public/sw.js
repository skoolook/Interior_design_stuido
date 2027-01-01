// Shows a reminder when Fitwise is closed, and opens the right page on a tap.
// Without a signal it shows a page that says so. It stores no page and no data.
self.addEventListener("install", () => self.skipWaiting());
// With preload the page is asked for at once, so this file never slows one down.
self.addEventListener("activate", (e) => e.waitUntil(Promise.all([self.clients.claim(), self.registration.navigationPreload?.enable()])));
const OFFLINE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>No signal</title>
<style>:root{color-scheme:light dark}body{font:17px/1.5 system-ui,sans-serif;margin:0;min-height:100dvh;display:grid;place-items:center;background:#f7f2ec;color:#1f1b18}main{max-width:22rem;padding:2rem;text-align:center}h1{font-size:2rem;margin:0 0 .5rem}button{font:inherit;font-weight:600;margin-top:1rem;padding:.7rem 1.6rem;border:0;border-radius:99px;background:#ab4727;color:#fff}@media(prefers-color-scheme:dark){body{background:#1b1816;color:#f5efe8}}</style>
<main><h1>No signal</h1><p>What you saved is kept on this phone and will be sent when the signal is back. This page opens again by itself.</p><p lang="ar" dir="rtl">لا توجد إشارة. ما حفظته محفوظ على هذا الهاتف وسيُرسل عند عودة الإشارة.</p><button onclick="location.reload()">Try now · <span lang="ar">حاول الآن</span></button></main>
<script>addEventListener("online",()=>location.reload())</script></html>`;
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate" || e.request.method !== "GET") return;
  e.respondWith((async () => {
    try { return (await e.preloadResponse) || (await fetch(e.request)); }
    catch { return new Response(OFFLINE, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }); }
  })());
});
self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(m.title || "Fitwise", { body: m.body, tag: m.tag, icon: "/icon-192.png", badge: "/icon-192.png", data: m.href }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const to = new URL(e.notification.data || "/dashboard", self.location.origin);
  if (to.origin !== self.location.origin) return;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (all) => {
    const open = all.find((c) => "navigate" in c);
    if (open) { await open.focus(); return open.navigate(to.href).catch(() => self.clients.openWindow(to.href)); }
    return self.clients.openWindow(to.href);
  }));
});
