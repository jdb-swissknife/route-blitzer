// The connected release has its own fail-closed entrypoint. Ordinary development
// composition remains available for regressions, never as this release launcher.
if (!process.env.PULSIA_CONNECTED_CONFIG) {
  throw new Error("Connected release requires an explicit bounded configuration");
}
await import("./index");
export {};
