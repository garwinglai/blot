/**
 * Service worker for the Blot Admin home-screen app.
 *
 * ⚠️ THIS WORKER DELIBERATELY DOES NOT CACHE ANYTHING.
 *
 * Its only job is to be alive when a push arrives — a push event can only be
 * delivered to a service worker, which is the whole reason this file exists. A
 * caching worker would serve stale admin pages and stale JS chunks after every
 * deploy, and the failure is silent: you would be looking at yesterday's
 * numbers with no indication anything was wrong. The `fetch` listener below is
 * an empty pass-through — it never calls respondWith, so every request goes to
 * the network exactly as it would with no worker installed. It is present only
 * because Chromium's installability check wants a fetch handler.
 *
 * Served from /sw.js (root scope) so one registration covers all of /admin.
 */

// Take over immediately rather than waiting for every tab to close. A worker
// that only activates on the next cold start means a fixed push handler can sit
// unused for days.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", () => {});

self.addEventListener("push", (event) => {
  // Never trust the payload to be valid JSON. A malformed push must still show
  // something rather than throwing inside the handler and showing nothing —
  // Chrome punishes a push that displays no notification.
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }

  const title = payload.title || "Blot";
  const options = {
    body: payload.body || "",
    // Full colour, shown as the large icon on the notification itself.
    icon: "/pwa/icon-192.png",
    // ⚠️ MUST be the transparent badge, never one of the icons above. Android
    // renders the status-bar icon as a SILHOUETTE — it discards colour and fills
    // every opaque pixel white, keeping only alpha. The icons are flattened onto
    // paper, so every pixel is opaque and the status bar showed a solid white
    // square. badge-96.png is the mark on a transparent field.
    badge: "/pwa/badge-96.png",
    // A tag collapses repeats in the tray. Signups pass a per-user tag so two
    // different people never overwrite each other.
    tag: payload.tag || "blot-admin",
    // Android silently drops the sound/vibration for a notification that
    // replaces one with the same tag unless this is set.
    renotify: Boolean(payload.tag),
    requireInteraction: false,
    data: { url: payload.url || "/admin/users" },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = event.notification.data?.url || "/admin/users";

  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // Reuse an admin window if one is already open — opening a second copy of
      // the installed app is jarring and loses whatever was on screen.
      for (const client of all) {
        if (new URL(client.url).pathname.startsWith("/admin")) {
          await client.focus();
          if ("navigate" in client) await client.navigate(target);
          return;
        }
      }
      await self.clients.openWindow(target);
    })()
  );
});
