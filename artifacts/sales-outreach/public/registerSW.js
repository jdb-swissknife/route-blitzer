// Route Blitzer service-worker kill switch (S67): register + immediate
// cleanup. The self-destructing /sw.js purges caches and unregisters itself;
// this stub exists so legacy pages referencing registerSW.js load cleanly.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const registration of registrations) {
        registration.unregister();
      }
      if ("caches" in window) {
        caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key))));
      }
    });
  });
}
