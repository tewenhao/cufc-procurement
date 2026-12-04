// Service worker: shows push notifications and opens the request when one
// is tapped. It does not cache anything.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "CUFC kit", {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      tag: data.tag,
      // A newer message about the same request replaces the old one; without
      // renotify it would do so silently.
      renotify: Boolean(data.tag),
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          await client.focus();
          try {
            await client.navigate(url);
          } catch {
            // Some browsers only allow navigating pages this worker controls.
          }
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
