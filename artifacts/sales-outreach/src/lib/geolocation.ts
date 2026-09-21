export type GeoCoordinate = {
  latitude: number;
  longitude: number;
};

export type LocatedNeighborhood = {
  id: number;
  latitude: number | null;
  longitude: number | null;
};

/** A GPS fix with its reported accuracy radius in meters. */
export type LocationFix = {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
};

export type WatchLocationBestFixOptions = {
  /** Browser cache allowance. Use 0 for an explicit fresh find-me request. */
  maximumAgeMs?: number;
  /** How long to keep listening for a better fix before resolving with the best seen. Default 8000ms. */
  convergenceMs?: number;
  /** Resolve early once accuracy is at or below this many meters. Default 25. */
  targetAccuracyMeters?: number;
  /** Reject samples whose timestamp is older than this many milliseconds. Default 5000ms. */
  maxSampleAgeMs?: number;
};

export type WatchLocationUpdatesOptions = {
  /** Minimum milliseconds between callbacks. Default 3000ms. */
  minIntervalMs?: number;
  /** Reject samples whose timestamp is older than this many milliseconds. Default 5000ms. */
  maxSampleAgeMs?: number;
};

/** Stop a continuous location watch started by {@link watchLocationUpdates}. */
export type StopLocationWatch = () => void;

const DEFAULT_CONVERGENCE_MS = 8_000;
const DEFAULT_TARGET_ACCURACY_M = 25;
const DEFAULT_MAX_SAMPLE_AGE_MS = 5_000;
const DEFAULT_MIN_INTERVAL_MS = 3_000;

/** Return the closest campaign neighborhood to a GPS coordinate. */
export function findNearestNeighborhood<T extends LocatedNeighborhood>(
  neighborhoods: T[],
  location: GeoCoordinate,
): T | null {
  let nearest: T | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;

  for (const neighborhood of neighborhoods) {
    if (neighborhood.latitude == null || neighborhood.longitude == null) continue;

    const latitudeDelta = neighborhood.latitude - location.latitude;
    const longitudeDelta = neighborhood.longitude - location.longitude;
    const distance = latitudeDelta * latitudeDelta + longitudeDelta * longitudeDelta;

    if (distance < nearestDistance) {
      nearest = neighborhood;
      nearestDistance = distance;
    }
  }

  return nearest;
}

function toFix(position: GeolocationPosition): LocationFix {
  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracy: position.coords.accuracy,
    timestamp: position.timestamp,
  };
}

function isFreshSample(timestamp: number, maxSampleAgeMs: number): boolean {
  const age = Date.now() - timestamp;
  return Number.isFinite(timestamp) && age >= -1000 && age <= maxSampleAgeMs;
}

function geolocationUnavailableError(): Error {
  return new Error("Location is not available in this browser.");
}

/**
 * Collect GPS fixes with watchPosition and resolve with the best-accuracy fix.
 *
 * - Resolves early once a fix reports accuracy <= targetAccuracyMeters.
 * - Resolves with the best fix observed once the convergence window closes.
 * - Stale samples (older than maxSampleAgeMs) never win.
 * - Rejects only when geolocation is unavailable, permission is denied (or another
 *   hard error occurs) before any usable fix arrives. A usable fix is never
 *   discarded in favor of an error.
 */
export function watchLocationBestFix(
  options: WatchLocationBestFixOptions = {},
): Promise<LocationFix> {
  const convergenceMs = options.convergenceMs ?? DEFAULT_CONVERGENCE_MS;
  const targetAccuracyMeters = options.targetAccuracyMeters ?? DEFAULT_TARGET_ACCURACY_M;
  const maxSampleAgeMs = options.maxSampleAgeMs ?? DEFAULT_MAX_SAMPLE_AGE_MS;

  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return Promise.reject(geolocationUnavailableError());
  }

  return new Promise((resolve, reject) => {
    let best: LocationFix | null = null;
    let settled = false;
    let watchId: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      try {
        navigator.geolocation?.clearWatch(watchId ?? -1);
      } catch {
        // a broken stub must not mask a usable fix
      }
      if (best != null) resolve(best);
      else reject(new Error("No GPS fix arrived before the location request timed out."));
    };

    try {
      watchId = navigator.geolocation.watchPosition(
        (position) => {
          if (settled) return;
          if (!Number.isFinite(position.coords.latitude) || !Number.isFinite(position.coords.longitude)) return;
          if (Math.abs(position.coords.latitude) > 90 || Math.abs(position.coords.longitude) > 180 || (position.coords.latitude === 0 && position.coords.longitude === 0)) return;
          if (!Number.isFinite(position.coords.accuracy) || position.coords.accuracy < 0) return;
          if (!isFreshSample(position.timestamp, maxSampleAgeMs)) return;
          const fix = toFix(position);
          if (best == null || fix.accuracy < best.accuracy) best = fix;
          if (best != null && best.accuracy <= targetAccuracyMeters) finish();
        },
        (error) => {
          if (settled) return;
          // Never throw away a usable fix because of a later soft/hard error.
          if (best != null) {
            finish();
            return;
          }
          settled = true;
          if (timer !== undefined) clearTimeout(timer);
          try {
            navigator.geolocation?.clearWatch(watchId ?? -1);
          } catch {
            // ignore
          }
          reject(error);
        },
        {
          enableHighAccuracy: true,
          timeout: convergenceMs + 4_000,
          maximumAge: options.maximumAgeMs ?? DEFAULT_MAX_SAMPLE_AGE_MS,
        },
      );
      timer = setTimeout(finish, convergenceMs);
    } catch (error) {
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      reject(error instanceof Error ? error : geolocationUnavailableError());
    }
  });
}

/**
 * Continuous, throttled location watch for the map dot while a map is open.
 * Stale samples (older than maxSampleAgeMs) are ignored. Position errors stop
 * the stream silently; callers keep whatever dot they last drew.
 */
export function watchLocationUpdates(
  onUpdate: (fix: LocationFix) => void,
  options: WatchLocationUpdatesOptions = {},
): StopLocationWatch {
  const minIntervalMs = options.minIntervalMs ?? DEFAULT_MIN_INTERVAL_MS;
  const maxSampleAgeMs = options.maxSampleAgeMs ?? DEFAULT_MAX_SAMPLE_AGE_MS;

  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return () => undefined;
  }

  let lastEmit = 0;
  const watchId = navigator.geolocation.watchPosition(
    (position) => {
      if (!isFreshSample(position.timestamp, maxSampleAgeMs)) return;
      const now = Date.now();
      if (now - lastEmit < minIntervalMs) return;
      lastEmit = now;
      onUpdate(toFix(position));
    },
    () => undefined,
    {
      enableHighAccuracy: true,
      timeout: 20_000,
      maximumAge: DEFAULT_MAX_SAMPLE_AGE_MS,
    },
  );

  return () => {
    try {
      navigator.geolocation?.clearWatch(watchId);
    } catch {
      // ignore
    }
  };
}

/**
 * One-shot location request backed by {@link watchLocationBestFix}: resolves
 * with a converged fix (early once accuracy is good) instead of the first,
 * often-inaccurate sample. Kept as a GeolocationPosition-shaped object so
 * existing callers keep working unchanged.
 */
export async function getCurrentLocation(): Promise<GeolocationPosition> {
  const fix = await watchLocationBestFix();
  return {
    coords: {
      latitude: fix.latitude,
      longitude: fix.longitude,
      accuracy: fix.accuracy,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
    },
    timestamp: fix.timestamp,
  } as GeolocationPosition;
}

export function describeLocationError(error: unknown): string {
  // Safari keeps a PER-SITE location decision that is separate from the
  // global "Allow websites to ask" setting — and a denied decision is cached
  // until the page is reloaded. Point users at the exact switch.
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const isIOS =
    /iPhone|iPad|iPod/.test(ua) ||
    (typeof navigator !== "undefined" && /Macintosh/.test(ua) && navigator.maxTouchPoints > 1);

  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as GeolocationPositionError).code;
    if (code === 1) {
      if (isIOS) {
        return "Safari is blocking location for this site (the per-site setting, not the global one). Fix: tap the aA / settings icon left of the address bar → Website Settings → Location → Allow. Also check Settings → Privacy & Security → Location Services → Safari is on. Then reload this page — Safari caches the denial until you do.";
      }
      return "Location is blocked for this site. Open this site's browser permissions, allow Location, then reload. Or manually select the actual door on the map.";
    }
    if (code === 3) {
      return "The location request timed out. Move outside or closer to a window and try again.";
    }
    if (code === 2) {
      return "Your location could not be determined right now. You can still choose the territory manually.";
    }
  }

  return error instanceof Error
    ? error.message
    : "We could not determine your location. You can still choose the territory manually.";
}
