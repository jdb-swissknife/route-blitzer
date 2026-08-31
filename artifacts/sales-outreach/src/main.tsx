import { createRoot } from "react-dom/client";
import "./index.css";

function reportClientError(kind: string, error: unknown) {
  const normalized = error instanceof Error
    ? { message: error.message, stack: error.stack }
    : { message: String(error) };
  void fetch("/api/client-errors", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      kind,
      ...normalized,
      href: window.location.href,
      userAgent: navigator.userAgent,
    }),
    keepalive: true,
  }).catch(() => undefined);
}

window.addEventListener("error", (event) => {
  reportClientError("window-error", event.error ?? event.message);
});
window.addEventListener("unhandledrejection", (event) => {
  reportClientError("unhandled-rejection", event.reason);
});

// The Toledo hostname is a live testing door, not an offline PWA target yet.
// Remove any older service worker/cache so mobile tests cannot stay on a
// stale crashing bundle. Erica's separate hostname keeps its PWA behavior.
if (window.location.hostname === "route-blitzer.trustmvs.com" && "serviceWorker" in navigator) {
  void navigator.serviceWorker.getRegistrations().then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())));
  if ("caches" in window) {
    void caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key))));
  }
}

const root = createRoot(document.getElementById("root")!);
void import("./App")
  .then(({ default: App }) => root.render(<App />))
  .catch((error: unknown) => {
    reportClientError("app-import", error);
    root.render(
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
        <div className="rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-semibold">Route Blitzer could not load</h1>
          <p className="mt-2 text-sm text-slate-600">The error was recorded for diagnosis. Please reload this page.</p>
        </div>
      </div>,
    );
  });