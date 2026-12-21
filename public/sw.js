// Shows a notice if Vercel pauses the app for its usage limit (public/vercel-paused-sw.js).
importScripts("/vercel-paused-sw.js");
self.vercelPauseGuard("Snap & Track", null);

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
