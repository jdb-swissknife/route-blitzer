# Route Blitzer Session Prompt: GPS Door Logging + Street-Level Map

Project: Route Blitzer at /root/projects/route-blitzer
A D2D HVAC route planning tool for Erica's sales team in Atlanta. No auth,
single-rep mode. Designed for mobile field use.

Stack: pnpm monorepo, Node API (esbuild bundle) + React/Vite frontend,
Postgres, drizzle-orm, wouter, maplibre-gl, tailwind.

## STATE AT START OF THIS SESSION

Everything below is verified working. Do not re-do unless broken.

- API server + frontend served from single process on port 8099
  - Start: `DATABASE_URL="postgres:///route_blitzer?host=/var/run/postgresql" PORT=8099 node artifacts/api-server/dist/index.mjs`
  - Static serving + SPA fallback already in app.ts
  - Rebuild API: `node artifacts/api-server/build.mjs`
  - Rebuild frontend: `cd artifacts/sales-outreach && pnpm run build`
- Production URL: https://route-erica.mindvaultstudio.net (Cloudflare tunnel)
- Cloudflare tunnel config: /root/.cloudflared/config.yml (route-erica -> :8099)
- Crontab persistence: @reboot /usr/local/bin/route-blitzer-start
- DB: 55 neighborhoods seeded across 6 Atlanta zips
- Routes generate correctly (POST /api/routes/generate)
- Door log exists but requires manual address typing (the problem to fix)

## WHAT TO BUILD

Replace the current manual-typing door log with GPS-based tap-to-log.

### 1. Reverse Geocode API Endpoint

Add `POST /api/reverse-geocode` to the API server.

- Input: `{ latitude: number, longitude: number }`
- Uses Nominatim reverse API (free, no key):
  `https://nominatim.openstreetmap.org/reverse?lat=X&lon=Y&format=json`
  Header: `User-Agent: RouteBlitzer/1.0 (D2D HVAC route tool)`
- Returns: `{ address: string }` (e.g. "123 Main St, Lilburn, GA 30047")
- 8s timeout, graceful error if Nominatim is unreachable
- Add to: artifacts/api-server/src/routes/index.ts or a new route file
- Add to api.ts frontend client: `api.reverseGeocode(lat, lng)`

Reference: SVL project at /root/projects/sales-visit-log has a forward
geocoder at artifacts/api-server/src/lib/geocode.ts using the same
Census->Nominatim fallback pattern. Follow that convention.

### 2. GPS "Log This Door" on Neighborhood Detail Page

File: artifacts/sales-outreach/src/pages/neighborhood-detail.tsx

Current state: page shows neighborhood stats, a map centered on lat/lng,
and a "Get Directions" button. Visit history is read-only display.

Changes needed:

a) **Tighter map**: Center on `startAddress` coords (not the generic
   neighborhood centroid). Zoom 16-17 so individual houses are visible.
   If the neighborhood has a `startAddress`, geocode it for the map center.
   If not, fall back to lat/lng.

b) **"Log This Door" button** below the map. When tapped:
   - Call `navigator.geolocation.getCurrentPosition` with
     `{ enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }`
   - Show a brief "Getting your location..." state
   - On success: POST lat/lng to `/api/reverse-geocode`
   - Pre-fill the address into an inline visit form
   - On GPS failure: fall back to manual address input with a note
     "GPS unavailable -- enter address manually"

c) **Inline visit form** (same fields as current door-log.tsx VisitLogForm):
   - Address field pre-filled from reverse geocode (editable)
   - Outcome buttons: Answered, Not Home, Callback, Sale, Not Interested
   - Contact name, phone, HVAC age, gas, HEAR eligible, notes
   - Photo upload + voice recording (copy from door-log.tsx components)
   - On submit: POST /api/visits (existing endpoint, same as door-log)
   - After submit: show "Visit logged" + option to log another door

d) **Map tap handler**: rep can also tap any spot on the map to reverse
   geocode that location and pre-fill the address (for doors they already
   passed). Same reverse-geocode call, just using tap coordinates instead
   of GPS.

### 3. Remove or Deprecate the Door Log Tab

The current Door Log tab (door-log.tsx) uses a dropdown to select a
neighborhood then manually types an address. Once GPS logging works on
the neighborhood page, this tab is redundant.

- Either remove the Door Log tab from bottom nav, OR
- Convert it to a read-only visit history list (no form, just past visits)
- Keep it accessible but don't make the rep use it for logging

### 4. Mobile UX Considerations

- All buttons large enough for thumb tapping (min 44px height)
- The visit form should be a bottom sheet or full-screen modal on mobile
  (not a tiny card that requires scrolling past the map)
- GPS permission prompt: the first tap triggers browser permission.
  After grant, subsequent taps are instant.
- Show GPS accuracy in meters if available (helps rep know if they
  should step closer to the door)
- PWA: site is already a PWA with service worker. GPS works in installed
  PWA mode on both iOS and Android.

## KEY FILES

- Frontend pages: artifacts/sales-outreach/src/pages/
  - neighborhood-detail.tsx (main file to modify)
  - door-log.tsx (visit form components to copy, tab to deprecate)
- API client: artifacts/sales-outreach/src/lib/api.ts
- API routes: artifacts/api-server/src/routes/
  - home-visits.ts (visit CRUD)
  - index.ts (route registration)
- DB schema: lib/db/src/schema/ (visits table)
- Route map component: artifacts/sales-outreach/src/components/route-map.tsx
- App router: artifacts/sales-outreach/src/App.tsx (wouter routes + bottom nav)

## VERIFICATION

After building:

1. API rebuild: `node artifacts/api-server/build.mjs`
2. Frontend build: `cd artifacts/sales-outreach && pnpm run build`
3. Restart server: kill old process, restart on port 8099
4. Test reverse-geocode endpoint:
   `curl -X POST http://localhost:8099/api/reverse-geocode -H 'Content-Type: application/json' -d '{"latitude":33.8745,"longitude":-84.0912}'`
5. Verify at https://route-erica.mindvaultstudio.net/neighborhoods/17
   - Map should show street-level detail
   - "Log This Door" button should trigger GPS
   - Address should auto-fill
   - Visit form should submit successfully

## NOTES

- Nominatim free tier: 1 request/second. For D2D this is fine (rep logs
  one door at a time, not batch). Do not add caching -- not worth the
  complexity at this volume.
- iOS Safari requires HTTPS for geolocation. We have that via Cloudflare.
- The `capture="environment"` attribute on file inputs already works for
  photo capture (copy from door-log.tsx).
- Do not add auth or multi-rep support. This is a single-rep tool.
