/**
 * Knock Score calculation: 8-factor parcel-over-tract hierarchy.
 *
 * Data source hierarchy (John's rule: parcel overrides tract):
 *   1. Parcel-level (DeKalb county tax parcels) -- verified, ground truth
 *   2. Tract-level (ACS 5-year estimates) -- area average, labeled as estimate
 *   3. Door-confirmed (rep observation) -- highest authority for that home
 *
 * Factors and weights (100 pts total):
 *   Parcel-level (verified):
 *     - Owner occupancy proxy    20 pts
 *     - Home value fit           15 pts
 *     - Door volume per stop     10 pts
 *   Tract-level (ACS estimate):
 *     - HVAC replacement age     20 pts  (% built 1980-1999)
 *     - Gas infrastructure       10 pts  (% utility gas heating)
 *     - HEAR income eligibility  10 pts  (% households $50K-$100K)
 *     - Long ownership tenure    10 pts  (% moved in 15+ years ago)
 *   Door-confirmed:
 *     - Roof/HVAC condition       5 pts  (0 until rep confirms)
 */

export type DataSource = "parcel" | "tract" | "door";

export interface ScoreFactorRow {
  key: string;
  label: string;
  value: number;
  max: number;
  icon: string;
  source: DataSource;
  sourceLabel: string;
  detail?: string;
}

export interface ScoreBreakdown {
  model: string;
  totalScore: number;
  tier: string;
  rows: ScoreFactorRow[];
}

export interface ScoringInputs {
  // Parcel-level (verified)
  ownerOccupancyPct: number | null;
  medianHomeValue: number | null;
  parcelCount: number | null;
  // Tract-level (ACS estimate)
  pctBuilt1980to1999: number | null;
  pctGasHeat: number | null;
  pctIncome50to100K: number | null;
  pctOwned15yrPlus: number | null;
  // Door-confirmed (optional, 0 until confirmed)
  hvacConditionScore: number | null;
}

/**
 * Compute door-confirmed condition score from HVAC and roof condition values.
 *
 * HVAC: old_needs_replacement=+3, aging=+2, good_recent=+1
 * Roof: needs_replacement=+1, aging=+1, good=+0.5
 * Max combined: 5 points.
 */
export function computeConditionScore(
  hvacCondition: string | null | undefined,
  roofCondition: string | null | undefined,
): number {
  let score = 0;

  if (hvacCondition === "old_needs_replacement") score += 3;
  else if (hvacCondition === "aging") score += 2;
  else if (hvacCondition === "good_recent") score += 1;

  if (roofCondition === "needs_replacement") score += 1;
  else if (roofCondition === "aging") score += 1;
  else if (roofCondition === "good") score += 0.5;

  return Math.min(score, 5);
}

export function calcTier(score: number): string {
  if (score >= 80) return "priority";
  if (score >= 68) return "strong";
  if (score >= 55) return "backup";
  return "skip";
}

export function calcKnockScore(inputs: ScoringInputs): ScoreBreakdown {
  const rows: ScoreFactorRow[] = [];

  // --- Parcel-level factors (verified county data) ---

  // Owner occupancy proxy (20 pts, parcel-level)
  // Scales linearly: 80%+ owner-occupied = full 20 pts
  {
    const pct = inputs.ownerOccupancyPct ?? 0;
    const value = pct >= 80 ? 20 : Math.round((pct / 80) * 20);
    rows.push({
      key: "ownerOcc",
      label: "Owner occupancy proxy",
      value,
      max: 20,
      icon: "home",
      source: "parcel",
      sourceLabel: "Parcel-level (verified)",
      detail: inputs.ownerOccupancyPct != null
        ? `${Math.round(pct)}% owner-occupied (mailing vs site address)`
        : "No parcel data",
    });
  }

  // Home value fit (15 pts, parcel-level)
  // Under $200K: 15, $200K-$300K: 12, $300K-$400K: 5, above: 0
  {
    const val = inputs.medianHomeValue ?? 0;
    let value = 0;
    if (val > 0 && val < 200000) value = 15;
    else if (val >= 200000 && val < 300000) value = 12;
    else if (val >= 300000 && val < 400000) value = 5;
    else if (val >= 400000) value = 0;
    rows.push({
      key: "homeValue",
      label: "Home value fit",
      value,
      max: 15,
      icon: "dollar",
      source: "parcel",
      sourceLabel: "Parcel-level (verified)",
      detail: val > 0
        ? `Median appraised: $${Math.round(val / 1000)}K`
        : "No parcel data",
    });
  }

  // Door volume per stop (10 pts, parcel-level)
  // Scales: 40+ parcels = full 10 pts
  {
    const count = inputs.parcelCount ?? 0;
    const value = count >= 40 ? 10 : Math.round((count / 40) * 10);
    rows.push({
      key: "doorVolume",
      label: "Door volume per stop",
      value,
      max: 10,
      icon: "map",
      source: "parcel",
      sourceLabel: "Parcel-level (verified)",
      detail: count > 0 ? `${count} parcels in subdivision` : "No parcel data",
    });
  }

  // --- Tract-level factors (ACS estimate) ---

  // HVAC replacement age (20 pts, tract-level)
  // % homes built 1980-1999
  {
    const pct = inputs.pctBuilt1980to1999 ?? 0;
    let value = 0;
    if (pct >= 60) value = 20;
    else if (pct >= 40) value = 15;
    else if (pct >= 20) value = 10;
    else if (pct > 0) value = 5;
    rows.push({
      key: "hvacAge",
      label: "HVAC replacement age",
      value,
      max: 20,
      icon: "clock",
      source: "tract",
      sourceLabel: "Tract-level estimate (ACS)",
      detail: inputs.pctBuilt1980to1999 != null
        ? `${pct}% of tract homes built 1980-1999`
        : "No ACS data",
    });
  }

  // Gas infrastructure (10 pts, tract-level)
  // % homes using utility gas heating
  {
    const pct = inputs.pctGasHeat ?? 0;
    let value = 0;
    if (pct >= 75) value = 10;
    else if (pct >= 50) value = 7;
    else if (pct >= 25) value = 4;
    rows.push({
      key: "gas",
      label: "Gas infrastructure",
      value,
      max: 10,
      icon: "flame",
      source: "tract",
      sourceLabel: "Tract-level estimate (ACS)",
      detail: inputs.pctGasHeat != null
        ? `${pct}% of tract homes use utility gas`
        : "No ACS data",
    });
  }

  // HEAR income eligibility (10 pts, tract-level)
  // % households in $50K-$100K band
  {
    const pct = inputs.pctIncome50to100K ?? 0;
    let value = 0;
    if (pct >= 35) value = 10;
    else if (pct >= 25) value = 8;
    else if (pct >= 15) value = 6;
    else if (pct > 0) value = 3;
    rows.push({
      key: "hear",
      label: "HEAR income eligibility",
      value,
      max: 10,
      icon: "users",
      source: "tract",
      sourceLabel: "Tract-level estimate (ACS)",
      detail: inputs.pctIncome50to100K != null
        ? `${pct}% of tract households in $50K-$100K band`
        : "No ACS data",
    });
  }

  // Long ownership tenure (10 pts, tract-level)
  // % owners who moved in 15+ years ago
  {
    const pct = inputs.pctOwned15yrPlus ?? 0;
    let value = 0;
    if (pct >= 50) value = 10;
    else if (pct >= 40) value = 8;
    else if (pct >= 25) value = 5;
    else if (pct > 0) value = 2;
    rows.push({
      key: "tenure",
      label: "Long ownership tenure",
      value,
      max: 10,
      icon: "key",
      source: "tract",
      sourceLabel: "Tract-level estimate (ACS)",
      detail: inputs.pctOwned15yrPlus != null
        ? `${pct}% of owners moved in 15+ years ago`
        : "No ACS data",
    });
  }

  // --- Door-confirmed factor ---
  // Roof/HVAC condition (5 pts, door-confirmed)
  // 0 until a rep confirms at the door
  {
    const value = inputs.hvacConditionScore ?? 0;
    rows.push({
      key: "condition",
      label: "Roof/HVAC condition",
      value,
      max: 5,
      icon: "wrench",
      source: "door",
      sourceLabel: "Door-confirmed",
      detail: value > 0
        ? `Rep confirmed condition at door`
        : "Not yet confirmed at door",
    });
  }

  const totalScore = rows.reduce((sum, r) => sum + r.value, 0);

  return {
    model: "parcel-tract-8factor",
    totalScore,
    tier: calcTier(totalScore),
    rows,
  };
}
