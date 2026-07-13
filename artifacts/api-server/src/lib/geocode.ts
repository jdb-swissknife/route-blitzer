import { buildNominatimUserAgent } from "@workspace/market-config";

const NOMINATIM_UA = buildNominatimUserAgent("api");

export interface GeocodeResult {
  latitude: number;
  longitude: number;
  source: "census" | "nominatim";
}

/**
 * Forward geocode an address string to lat/lng.
 * Census geocoder primary (free, no key), Nominatim fallback.
 * Returns null if both fail or address is empty.
 */
export async function forwardGeocode(
  address: string,
): Promise<GeocodeResult | null> {
  const trimmed = address?.trim();
  if (!trimmed) return null;

  try {
    // Primary: US Census Bureau geocoder
    const censusUrl = new URL(
      "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress",
    );
    censusUrl.searchParams.set("address", trimmed);
    censusUrl.searchParams.set("benchmark", "Public_AR_Current");
    censusUrl.searchParams.set("format", "json");

    const censusRes = await fetch(censusUrl, {
      signal: AbortSignal.timeout(10_000),
    });
    if (censusRes.ok) {
      const censusData = (await censusRes.json()) as {
        result?: {
          addressMatches?: Array<{ coordinates?: { x: number; y: number } }>;
        };
      };
      const match = censusData.result?.addressMatches?.[0]?.coordinates;
      if (match) {
        return { latitude: match.y, longitude: match.x, source: "census" };
      }
    }
  } catch {
    // Census timeout/error -- fall through to Nominatim
  }

  try {
    // Fallback: OpenStreetMap Nominatim
    const nomUrl = new URL("https://nominatim.openstreetmap.org/search");
    nomUrl.searchParams.set("q", trimmed);
    nomUrl.searchParams.set("format", "json");
    nomUrl.searchParams.set("limit", "1");

    const nomRes = await fetch(nomUrl, {
      headers: { "User-Agent": NOMINATIM_UA },
      signal: AbortSignal.timeout(8_000),
    });

    if (nomRes.ok) {
      const nomData = (await nomRes.json()) as Array<{
        lat: string;
        lon: string;
      }>;
      if (nomData[0]) {
        return {
          latitude: parseFloat(nomData[0].lat),
          longitude: parseFloat(nomData[0].lon),
          source: "nominatim",
        };
      }
    }
  } catch {
    // Both failed
  }

  return null;
}
