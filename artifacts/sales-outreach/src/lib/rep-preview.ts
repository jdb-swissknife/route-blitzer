/** URL-scoped preview, deliberately not a cookie/localStorage/global login mode. */
export function repPreviewBase(
  pathname = typeof window === "undefined" ? "" : window.location.pathname,
): string | null {
  const match = pathname.match(/^\/rep-preview\/([^/]+)(?:\/|$)/);
  return match ? `/rep-preview/${match[1]}` : null;
}

export function isRepPreview(): boolean {
  return repPreviewBase() !== null;
}

export function previewApiUrl(input: string): string {
  const base = repPreviewBase();
  if (!base) return input;
  const url = new URL(input, window.location.origin);
  if (
    url.origin === window.location.origin &&
    url.pathname.startsWith("/api/") &&
    !url.pathname.startsWith("/api/rep-preview/")
  ) {
    url.pathname = `/api${base}${url.pathname.slice(4)}`;
    return url.toString();
  }
  return input;
}

/** Install before importing App: catches both shared helpers and legacy fetches. */
export function installRepPreviewFetch(): void {
  if (!isRepPreview()) return;
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const original = input instanceof Request ? input.url : String(input);
    const routed = previewApiUrl(original);
    const url = new URL(routed, window.location.origin);
    if (
      url.origin === window.location.origin &&
      url.pathname.startsWith("/api/")
    ) {
      // Never accept an explicitly supplied preview URL for a different rep.
      const base = `/api${repPreviewBase()}/`;
      if (!url.pathname.startsWith(base))
        return Promise.reject(
          new Error(
            "Rep preview scope cannot change without opening another preview.",
          ),
        );
      const method = (
        init?.method ?? (input instanceof Request ? input.method : "GET")
      ).toUpperCase();
      if (method !== "GET" && method !== "HEAD") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: "Rep portal preview is read-only.",
              code: "REP_PREVIEW_READ_ONLY",
            }),
            { status: 403, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
    }
    return nativeFetch(
      input instanceof Request ? new Request(routed, input) : routed,
      init,
    );
  };
}
