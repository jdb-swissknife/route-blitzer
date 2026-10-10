// An address lookup orients the map; it is never proof of GPS, a roof or a visit.
export type FieldAddressInput = { street: string; city: string; zip?: string };
export type FieldAddressLocation = {
  latitude: number;
  longitude: number;
  matchedAddress: string;
  source: "census";
};
export function validFieldAddress(input: FieldAddressInput): boolean {
  return typeof input.street === "string" && input.street.length <= 160 && !/[\u0000-\u001f\u007f]/.test(input.street) &&
    /^\d+[A-Za-z]?(?:-\d+)?\s+[\p{L}\p{N} .,'#/-]+$/u.test(input.street) &&
    typeof input.city === "string" && input.city.length >= 2 && input.city.length <= 80 && !/[\u0000-\u001f\u007f]/.test(input.city) &&
    /^[\p{L} .'-]+$/u.test(input.city) && (input.zip === undefined || input.zip === "" ||
      typeof input.zip === "string" && input.zip.length === 5 && /^\d{5}$/.test(input.zip));
}
export function fieldAddressUrl(input: FieldAddressInput): URL {
  if (!validFieldAddress(input)) throw new Error("Enter a street number, street and city. ZIP is optional; if supplied, use five digits.");
  const url = new URL("https://geocoding.geo.census.gov/geocoder/locations/address");
  for (const [key, value] of Object.entries({ street: input.street, city: input.city, ...(input.zip ? { zip: input.zip } : {}), state: "GA", benchmark: "Public_AR_Current", format: "json" })) {
    url.searchParams.set(key, value);
  }
  return url;
}
