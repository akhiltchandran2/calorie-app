// Offline launch: the app's page and its static files are kept, so opening the app
// from the Home Screen with no signal shows the app (and its offline photo queue)
// instead of Safari's error page. Online, the page always comes fresh from the network.
// API calls and Supabase are never cached.
const SHELL = "snap-shell-v1";
const MAX_STATIC = 150; // old builds' files are dropped beyond this

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Includes the old "vercel-paused" cache from the Vercel days.
      for (const key of await caches.keys()) if (key !== SHELL) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

async function keep(request, response) {
  const cache = await caches.open(SHELL);
  await cache.put(request, response);
  const keys = await cache.keys();
  const statics = keys.filter((k) => new URL(k.url).pathname.startsWith("/_next/static/"));
  for (const old of statics.slice(0, Math.max(0, statics.length - MAX_STATIC))) await cache.delete(old);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate" && url.pathname === "/") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) event.waitUntil(keep("/", response.clone()));
          return response;
        })
        .catch(async () => (await caches.match("/")) || Response.error()),
    );
    return;
  }

  // Build files have a content hash in their name, so a kept copy never goes stale.
  if (url.pathname.startsWith("/_next/static/") || /^\/icon-\d+\.png$|^\/icon\.svg$/.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            if (response.ok) event.waitUntil(keep(request, response.clone()));
            return response;
          }),
      ),
    );
  }
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data?.text() ?? "" };
  }
  event.waitUntil(
    self.registration.showNotification(payload.title || "Meal reminder", {
      body: payload.body || "Time to log your meal?",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: payload.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const openClient = clients.find((client) => "focus" in client);
      return openClient ? openClient.focus() : self.clients.openWindow(url);
    }),
  );
});
