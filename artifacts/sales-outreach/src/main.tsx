import { createRoot } from "react-dom/client";
import "./index.css";
import { installRepPreviewFetch } from "./lib/rep-preview";

installRepPreviewFetch();
import {georgiaOriginAction,georgiaCanonicalUrl} from './lib/field-origin';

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

// Pulsia Field is a live testing surface, not an offline PWA target yet.
// Remove any older service worker/cache on every served origin so local, VPS,
// and Cloudflare test sessions always load the current bundle.
if ("serviceWorker" in navigator) {
  void navigator.serviceWorker.getRegistrations().then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())));
  if ("caches" in window) {
    void caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key))));
  }
}

const root = createRoot(document.getElementById("root")!);
const originAction=georgiaOriginAction(window.location.href,window.top!==window.self);
if(originAction==='redirect')window.location.replace(georgiaCanonicalUrl(window.location.href));
else if(originAction==='open-directly')root.render(<div className="p-6"><h1>Open Georgia Field directly</h1><p>Location and microphone access require the app in its own tab, not an embedded page.</p><a href={georgiaCanonicalUrl(window.location.href)} target="_top">Open Georgia Field</a></div>);
else void import("./App")
  .then(({ default: App }) => root.render(<App />))
  .catch((error: unknown) => {
    reportClientError("app-import", error);
    root.render(
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
        <div className="rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-semibold">Pulsia Field could not load</h1>
          <p className="mt-2 text-sm text-slate-600">The error was recorded for diagnosis. Please reload this page.</p>
        </div>
      </div>,
    );
  });