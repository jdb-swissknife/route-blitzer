import { fieldAddressUrl, type FieldAddressInput, type FieldAddressLocation } from "../../../../lib/field-address";

export class AddressLocationError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export async function locateFieldAddress(input: FieldAddressInput, fetcher: typeof fetch = fetch): Promise<FieldAddressLocation> {
  let response: Response;
  try {
    response = await fetcher(fieldAddressUrl(input), { signal: AbortSignal.timeout(10000), redirect: "error" });
  } catch {
    throw new AddressLocationError(502, "Address lookup is unavailable. Try again or use GPS and tap the roof. Your draft is unchanged.");
  }
  if (!response.ok) throw new AddressLocationError(502, "Address lookup is unavailable. Try again or use GPS and tap the roof.");
  let data: any;
  try { data = await response.json(); } catch { throw new AddressLocationError(502, "Address lookup returned an unreadable result."); }
  if (!Array.isArray(data?.result?.addressMatches)) throw new AddressLocationError(502, "Address lookup returned an unreadable result.");
  const matches = data.result.addressMatches.filter((m: any) =>
    m?.addressComponents?.state === "GA" && (!input.zip || m.addressComponents.zip === input.zip) &&
    typeof m.matchedAddress === "string" && m.matchedAddress.length <= 300 &&
    m.matchedAddress.split(/\s+/)[0].toUpperCase() === input.street.split(/\s+/)[0].toUpperCase() &&
    typeof m.coordinates?.y === "number" && Number.isFinite(m.coordinates.y) && m.coordinates.y >= 30.3 && m.coordinates.y <= 35.1 &&
    typeof m.coordinates?.x === "number" && Number.isFinite(m.coordinates.x) && m.coordinates.x >= -85.7 && m.coordinates.x <= -80.7);
  if (!matches.length) throw new AddressLocationError(404, "No matching Georgia street address found. Check the city and ZIP, or use GPS and tap the roof.");
  if (matches.length !== 1) throw new AddressLocationError(409, "More than one address matched. Make the street address more specific before continuing.");
  const m = matches[0];
  return { latitude: m.coordinates.y, longitude: m.coordinates.x, matchedAddress: m.matchedAddress, source: "census" };
}
