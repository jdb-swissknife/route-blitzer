export type CampaignProduct = {
  code: "hvac" | "solar" | "battery";
  role: "targeting" | "offer_only";
  weight: number;
};

/** Explicit deployment configuration, never inferred from a tenant/team name.
 * Empty means legacy behavior. Malformed configuration fails closed.
 * IDs use the existing authenticated canonical workspace/team identity model.
 * This policy is availability only: it grants no installer or data access.
 */
export function solarFirstForScope(
  scope: { workspaceId: number; teamId: number },
  raw = process.env.PULSIA_SOLAR_FIRST_SCOPES_JSON,
): boolean {
  if (!raw) return false;
  const scopes: unknown = JSON.parse(raw);
  if (!Array.isArray(scopes) || scopes.some((value) => !value || typeof value !== "object"
    || Object.keys(value).some((key) => !["workspaceId", "teamId"].includes(key))
    || ![value.workspaceId, value.teamId].every((id) => Number.isSafeInteger(id) && id > 0))) {
    throw new Error("Invalid PULSIA_SOLAR_FIRST_SCOPES_JSON; explicit workspaceId/teamId pairs required");
  }
  return scopes.some((value) => value.workspaceId === scope.workspaceId && value.teamId === scope.teamId);
}

export function newCampaignProducts(products: CampaignProduct[] | undefined, solarFirst: boolean): CampaignProduct[] {
  if (!solarFirst) return products ?? [];
  if (products === undefined) return [{ code: "solar", role: "targeting", weight: 100 }];
  // An explicitly empty/invalid targeting mix must still fail normal validation.
  if (products.length === 0 || products.some((product) => product.code === "solar")) return products;
  return [...products, { code: "solar", role: "offer_only", weight: 0 }];
}
