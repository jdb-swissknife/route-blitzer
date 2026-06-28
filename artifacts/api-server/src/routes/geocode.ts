import { Router, type IRouter } from "express";

const router: IRouter = Router();

const NOMINATIM_UA = "RouteBlitzer/1.0 (D2D HVAC route tool)";

const US_STATES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR",
  california: "CA", colorado: "CO", connecticut: "CT", delaware: "DE",
  florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID",
  illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS",
  kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD",
  massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS",
  missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV",
  "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY",
  "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK",
  oregon: "OR", pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC",
  "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT",
  vermont: "VT", virginia: "VA", washington: "WA", "west virginia": "WV",
  wisconsin: "WI", wyoming: "WY", "district of columbia": "DC",
};

function abbreviateState(state: string): string {
  return US_STATES[state.toLowerCase()] || state;
}

/** Build a concise address like "123 Main St, Lilburn, GA 30047" from Nominatim address parts. */
function formatAddress(addr: Record<string, string>): string {
  const houseNum = addr.house_number || "";
  const street = addr.road || addr.pedestrian || addr.residential || addr.path || "";
  const streetPart = [houseNum, street].filter(Boolean).join(" ");
  const city = addr.city || addr.town || addr.village || addr.hamlet || addr.suburb || "";
  const state = addr.state ? abbreviateState(addr.state) : "";
  const zip = addr.postcode || "";
  return [streetPart, city, state, zip].filter(Boolean).join(", ");
}

/** Reverse geocode: lat/lng -> address string. Uses Nominatim reverse API. */
router.post("/reverse-geocode", async (req, res): Promise<void> => {
  const { latitude, longitude } = req.body ?? {};
  if (typeof latitude !== "number" || typeof longitude !== "number") {
    res.status(400).json({ error: "latitude and longitude must be numbers" });
    return;
  }

  try {
    const url = new URL("https://nominatim.openstreetmap.org/reverse");
    url.searchParams.set("lat", String(latitude));
    url.searchParams.set("lon", String(longitude));
    url.searchParams.set("format", "json");
    url.searchParams.set("addressdetails", "1");

    const response = await fetch(url, {
      headers: { "User-Agent": NOMINATIM_UA },
      signal: AbortSignal.timeout(8_000),
    });

    if (!response.ok) {
      res.status(502).json({ error: "Geocode service unavailable" });
      return;
    }

    const data = (await response.json()) as {
      display_name?: string;
      address?: Record<string, string>;
    };

    const address = data.address ? formatAddress(data.address) : data.display_name || "";
    res.json({ address });
  } catch {
    res.status(502).json({ error: "Reverse geocode failed" });
  }
});

/** Forward geocode: address string -> lat/lng. Census primary, Nominatim fallback. */
router.post("/geocode", async (req, res): Promise<void> => {
  const { address } = req.body ?? {};
  if (typeof address !== "string" || !address.trim()) {
    res.status(400).json({ error: "address is required" });
    return;
  }

  try {
    // Primary: US Census Bureau geocoder (free, no key, no hard rate limit)
    const censusUrl = new URL("https://geocoding.geo.census.gov/geocoder/locations/onelineaddress");
    censusUrl.searchParams.set("address", address);
    censusUrl.searchParams.set("benchmark", "Public_AR_Current");
    censusUrl.searchParams.set("format", "json");

    const censusRes = await fetch(censusUrl, { signal: AbortSignal.timeout(10_000) });
    if (censusRes.ok) {
      const censusData = (await censusRes.json()) as {
        result?: { addressMatches?: Array<{ coordinates?: { x: number; y: number } }> };
      };
      const match = censusData.result?.addressMatches?.[0]?.coordinates;
      if (match) {
        res.json({ latitude: match.y, longitude: match.x });
        return;
      }
    }

    // Fallback: OpenStreetMap Nominatim
    const nomUrl = new URL("https://nominatim.openstreetmap.org/search");
    nomUrl.searchParams.set("q", address);
    nomUrl.searchParams.set("format", "json");
    nomUrl.searchParams.set("limit", "1");

    const nomRes = await fetch(nomUrl, {
      headers: { "User-Agent": NOMINATIM_UA },
      signal: AbortSignal.timeout(8_000),
    });

    if (!nomRes.ok) {
      res.status(502).json({ error: "Geocode service unavailable" });
      return;
    }

    const nomData = (await nomRes.json()) as Array<{ lat: string; lon: string }>;
    if (nomData[0]) {
      res.json({ latitude: parseFloat(nomData[0].lat), longitude: parseFloat(nomData[0].lon) });
      return;
    }

    res.status(404).json({ error: "Address not found" });
  } catch {
    res.status(502).json({ error: "Geocode failed" });
  }
});

export default router;
