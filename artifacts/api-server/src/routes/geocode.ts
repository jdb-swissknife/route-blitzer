import { Router, type IRouter } from "express";
import { buildNominatimUserAgent } from "@workspace/market-config";
import { forwardGeocode } from "../lib/geocode";

const router: IRouter = Router();

const NOMINATIM_UA = buildNominatimUserAgent("route");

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

  const result = await forwardGeocode(address);
  if (result) {
    res.json({ latitude: result.latitude, longitude: result.longitude });
  } else {
    res.status(404).json({ error: "Address not found" });
  }
});

export default router;
