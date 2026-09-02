// Route Blitzer service-worker kill switch (S67).
//
// History: vite-plugin-pwa precached the app bundle; a long-lived tab kept
// the old worker alive, so browsers stayed on stale code (the planner kept
// saving to the removed legacy endpoint). This worker intentionally does
// NOTHING but clean up: it purges every cache and unregisters itself.
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.map((name) => caches.delete(name)));
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.map((name) => caches.delete(name)));
      await self.registration.unregister();
      await self.clients.claim();
      const clients = await self.clients.matchAll({ type: "window" });
      for (const client of clients) {
        await client.navigate(client.url);
      }
    })(),
  );
});

// No fetch handler: after unregister, the network serves everything.
