// Shows a reminder when Fitwise is closed, and opens the right page on a tap. It stores nothing.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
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
