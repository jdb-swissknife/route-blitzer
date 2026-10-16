import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { execFileSync } from 'node:child_process';
const buildTimestamp = new Date().toISOString();
const buildVersion = process.env.PULSIA_BUILD_VERSION ?? 'ga-roof-1';
const revision = process.env.PULSIA_BUILD_REVISION ?? execFileSync('git',['rev-parse','--short=12','HEAD'],{encoding:'utf8'}).trim();
const buildId = `${buildVersion}-${revision}-${buildTimestamp}`;

const rawPort = process.env.PORT ?? "3000";
const port = Number(rawPort);
const basePath = process.env.BASE_PATH ?? "/";

export default defineConfig({
  define: {
    __FIELD_BUILD__: JSON.stringify({version:buildVersion,timestamp:buildTimestamp,id:buildId}),
  },
  base: basePath,
  plugins: [
    react(),
    tailwindcss(),
    // PWA plugin removed (S67): its precaching service worker kept browsers
    // on stale bundles — the planner tab stayed on the pre-S67 app whose
    // legacy save endpoint 409s. The server now serves a self-destructing
    // kill-switch /sw.js (see api-server app.ts) that unregisters workers and
    // purges caches on every client, and the manifest is copied verbatim.
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
    },
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
    proxy: {
      "/api": {
        target: process.env.VITE_API_URL ?? "http://localhost:8091",
        changeOrigin: true,
      },
    },
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
  },
});
