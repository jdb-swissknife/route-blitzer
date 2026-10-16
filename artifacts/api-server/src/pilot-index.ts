// Separate real-pilot launcher: never replaces the owner-gated staging contract.
if (process.env.PULSIA_GEORGIA_PILOT !== "true" || process.env.PULSIA_CONNECTED_CONFIG) throw new Error("Dedicated Georgia pilot configuration required");
const db = new URL(process.env.DATABASE_URL ?? "");
if (!db.pathname.startsWith("/pulsia_ga_") || !db.searchParams.get("host")?.startsWith("/") || process.env.HOST !== "127.0.0.1") throw new Error("Isolated pilot database and loopback listener required");
if (!/^https:\/\/pulsia-georgia\.trustmvs\.com$/.test(process.env.PULSIA_PILOT_ORIGIN ?? "") || !process.env.PULSIA_PILOT_WRITE_PAUSE_FILE) throw new Error("Exact HTTPS origin and write-pause path required");
await import("./index");
export {};
