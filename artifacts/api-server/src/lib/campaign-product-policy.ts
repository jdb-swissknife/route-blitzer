export type CampaignProduct = {
  code: "hvac" | "solar" | "battery";
  role: "targeting" | "offer_only";
  weight: number;
};

/** All new Pulsia Field campaigns are solar-first with HVAC logging available.
 * The former deployment allowlist no longer controls this product default.
 * This is offering availability, never authorization, qualification or interest.
 * Existing campaign settings and scoring roles are not rewritten.
 */
export function solarFirstForScope(
  _scope: { workspaceId: number; teamId: number },
  _legacyRaw = process.env.PULSIA_SOLAR_FIRST_SCOPES_JSON,
): boolean {
  return true;
}

export function newCampaignProducts(products: CampaignProduct[] | undefined, solarFirst: boolean): CampaignProduct[] {
  if (!solarFirst) return products ?? [];
  if (products === undefined) return [{ code: "solar", role: "targeting", weight: 100 }, { code: "hvac", role: "offer_only", weight: 0 }];
  // An explicitly empty/invalid targeting mix must still fail normal validation.
  if (products.length === 0) return products;
  const result = [...products];
  for (const code of ["solar", "hvac"] as const) {
    if (!result.some(product => product.code === code)) result.push({ code, role: "offer_only", weight: 0 });
  }
  return result;
}
