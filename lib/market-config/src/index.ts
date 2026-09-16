export type SourceVeracity =
  | "parcel_verified"
  | "public_record_verified"
  | "tract_estimate"
  | "proxy"
  | "door_confirmed"
  | "unavailable"
  | "dev_only";

export type SalesVerticalKey =
  | "hvac"
  | "roofing"
  | "solar"
  | "pest"
  | "security"
  | "home_services"
  | "field_sales"
  | "other";

export type ScoreBandKey = "priority" | "strong" | "backup" | "skip";

export type ScoreFactorConfig = {
  key: string;
  label: string;
  maxPoints: number;
  source: SourceVeracity;
  description: string;
  productionRule: "active" | "label_only" | "exclude_until_verified";
};

export type MarketConfig = {
  app: {
    productName: string;
    releaseName: string;
    templateName: string;
    tagline: string;
    sourceParam: string;
    publicBaseUrl: string;
    publicApiBaseUrl: string;
    coachUrl: string;
    defaultCampaignId: number | null;
  };
  team: {
    customerName: string;
    salesTeamName: string;
    defaultManagerName: string;
  };
  geography: {
    marketSlug: string;
    city: string;
    state: string;
    counties: string[];
    targetZipCodes: string[];
    defaultMapCenter: { latitude: number; longitude: number; zoom: number };
  };
  vertical: {
    key: SalesVerticalKey;
    label: string;
    doorMotion: string;
    inspectionCta: string;
    conditionSubjectLabel: string;
  };
  data: {
    rootDir: string;
    parcelDir: string;
    acsDir: string;
    permitDir: string;
    auditDir: string;
    sourcePolicy: string;
  };
  scoring: {
    modelName: string;
    displayName: string;
    scoreBands: Record<ScoreBandKey, { min: number; label: string }>;
    factors: ScoreFactorConfig[];
  };
  features: {
    zonePlanning: boolean;
    visitLogging: boolean;
    appointments: boolean;
    jobPipeline: boolean;
    coaching: boolean;
    trainingLink: boolean;
  };
  deploymentDefaults: {
    hostname: string;
    databaseName: string;
    suggestedPort: number;
    supervisorName: string;
    logPath: string;
  };
};

export const SOURCE_VERACITY_LABELS: Record<SourceVeracity, string> = {
  parcel_verified: "Parcel verified",
  public_record_verified: "Public record verified",
  tract_estimate: "Tract estimate",
  proxy: "Proxy",
  door_confirmed: "Door-confirmed",
  unavailable: "Unavailable",
  dev_only: "Development-only",
};

export const routeEricaMarketConfig: MarketConfig = {
  app: {
    productName: "Pulsia Field",
    releaseName: "V1",
    templateName: "Market Route OS",
    tagline: "D2D HVAC route planning",
    sourceParam: "route-blitzer",
    publicBaseUrl: "https://route-blitzer.trustmvs.com",
    publicApiBaseUrl: "https://route-blitzer.trustmvs.com/api",
    coachUrl: "https://jdb-swissknife.github.io/sales-team-training/",
    defaultCampaignId: null,
  },
  team: {
    customerName: "Route Erica",
    salesTeamName: "Atlanta HVAC team",
    defaultManagerName: "Erica",
  },
  geography: {
    marketSlug: "route-erica-atlanta-hvac",
    city: "Atlanta",
    state: "GA",
    counties: ["DeKalb", "Gwinnett"],
    targetZipCodes: ["30039", "30087", "30047", "30084", "30021", "30071"],
    defaultMapCenter: { latitude: 33.86, longitude: -84.08, zoom: 10 },
  },
  vertical: {
    key: "hvac",
    label: "HVAC",
    doorMotion: "inspection-first door knocking",
    inspectionCta: "free inspection",
    conditionSubjectLabel: "HVAC",
  },
  data: {
    rootDir: "data/route-erica-atlanta-hvac",
    parcelDir: "data/parcel-subdivision-pilot",
    acsDir: "data/acs-tract-data",
    permitDir: "data/dekalb-hvac",
    auditDir: "docs/markets/route-erica-atlanta-hvac",
    sourcePolicy:
      "Use verified county parcel/public records and ACS tract estimates. Never invent production scoring inputs; label proxies and unavailable fields explicitly.",
  },
  scoring: {
    modelName: "parcel-tract-8factor",
    displayName: "Parcel-over-tract 8-factor model",
    scoreBands: {
      priority: { min: 80, label: "Priority" },
      strong: { min: 68, label: "Strong" },
      backup: { min: 55, label: "Backup" },
      skip: { min: 0, label: "Skip" },
    },
    factors: [
      {
        key: "owner_occupancy",
        label: "Owner occupancy proxy",
        maxPoints: 20,
        source: "parcel_verified",
        description: "County parcel fields or verified owner-occupancy proxy.",
        productionRule: "active",
      },
      {
        key: "home_value_fit",
        label: "Home value fit",
        maxPoints: 15,
        source: "parcel_verified",
        description: "County assessed/appraised value fit for the offer.",
        productionRule: "active",
      },
      {
        key: "door_volume",
        label: "Door volume per stop",
        maxPoints: 10,
        source: "parcel_verified",
        description: "Subdivision parcel count for efficient knocking routes.",
        productionRule: "active",
      },
      {
        key: "replacement_age",
        label: "HVAC replacement age",
        maxPoints: 20,
        source: "tract_estimate",
        description:
          "ACS home-age tract estimate until parcel-level system age exists.",
        productionRule: "active",
      },
      {
        key: "fuel_or_infrastructure",
        label: "Gas infrastructure",
        maxPoints: 10,
        source: "tract_estimate",
        description: "ACS heating fuel estimate for likely gas infrastructure.",
        productionRule: "active",
      },
      {
        key: "income_fit",
        label: "HEAR income eligibility",
        maxPoints: 10,
        source: "tract_estimate",
        description: "ACS income-band estimate for rebate-fit likelihood.",
        productionRule: "active",
      },
      {
        key: "ownership_tenure",
        label: "Long ownership tenure",
        maxPoints: 10,
        source: "tract_estimate",
        description:
          "ACS tenure estimate for likely deferred replacement need.",
        productionRule: "active",
      },
      {
        key: "condition",
        label: "Roof/HVAC condition",
        maxPoints: 5,
        source: "door_confirmed",
        description: "Condition observed or captured by the rep at the door.",
        productionRule: "active",
      },
    ],
  },
  features: {
    zonePlanning: true,
    visitLogging: true,
    appointments: true,
    jobPipeline: true,
    coaching: true,
    trainingLink: true,
  },
  deploymentDefaults: {
    hostname: "route-blitzer.trustmvs.com",
    databaseName: "route_blitzer",
    suggestedPort: 8099,
    supervisorName: "route-blitzer-supervise",
    logPath: "/var/log/route-blitzer.log",
  },
};

/**
 * The Toledo pilot is a separate campaign-first surface on the same
 * application. Keep the legacy Atlanta configuration available for
 * route-erica.trustmvs.com, but do not make the external Toledo test inherit
 * its HVAC/Atlanta defaults.
 */
export const toledoSolarMarketConfig: MarketConfig = {
  app: {
    productName: "Pulsia Field",
    releaseName: "V1",
    templateName: "Toledo Solar Blitz",
    tagline: "Toledo Solar field territory and follow-up",
    sourceParam: "toledo-solar-blitz",
    publicBaseUrl: "https://route-blitzer.trustmvs.com",
    publicApiBaseUrl: "https://route-blitzer.trustmvs.com/api",
    coachUrl: "https://jdb-swissknife.github.io/sales-team-training/",
    defaultCampaignId: 191,
  },
  team: {
    customerName: "Toledo Solar",
    salesTeamName: "Toledo Solar Blitz",
    defaultManagerName: "John Bird and Erica Torres",
  },
  geography: {
    marketSlug: "toledo-solar-blitz",
    city: "Toledo",
    state: "OH",
    counties: ["Synthetic"],
    targetZipCodes: ["43551"],
    defaultMapCenter: { latitude: 41.6528, longitude: -83.5379, zoom: 13 },
  },
  vertical: {
    key: "solar",
    label: "Solar",
    doorMotion: "solar-first qualification at the door",
    inspectionCta: "solar consultation",
    conditionSubjectLabel: "solar fit",
  },
  data: {
    rootDir: "data/toledo-solar-blitz",
    parcelDir: "data/parcel-subdivision-pilot",
    acsDir: "data/acs-tract-data",
    permitDir: "data/toledo-solar-blitz",
    auditDir: "docs/markets/toledo-solar-blitz",
    sourcePolicy:
      "Synthetic Toledo campaign data only. Solar is primary; HVAC is offer-only. Scores remain hidden until verified solar targeting inputs exist.",
  },
  scoring: {
    modelName: "synthetic-hidden",
    displayName: "Scores hidden for synthetic pilot",
    scoreBands: {
      priority: { min: 0, label: "Hidden" },
      strong: { min: 0, label: "Hidden" },
      backup: { min: 0, label: "Hidden" },
      skip: { min: 0, label: "Hidden" },
    },
    factors: [],
  },
  features: {
    zonePlanning: true,
    visitLogging: true,
    appointments: true,
    jobPipeline: true,
    coaching: true,
    trainingLink: true,
  },
  deploymentDefaults: {
    hostname: "route-blitzer.trustmvs.com",
    databaseName: "route_blitzer_blitz_test",
    suggestedPort: 8099,
    supervisorName: "route-blitzer-supervise",
    logPath: "/var/log/route-blitzer.log",
  },
};

function runtimeHostname(): string {
  if (typeof globalThis !== "object" || !("location" in globalThis)) return "";
  const runtime = globalThis as { location?: { hostname?: string } };
  return runtime.location?.hostname ?? "";
}

export const marketConfig = routeEricaMarketConfig;

export function buildCoachHref(repName?: string): string {
  const url = new URL(marketConfig.app.coachUrl);
  url.searchParams.set("source", marketConfig.app.sourceParam);
  url.searchParams.set("api", marketConfig.app.publicApiBaseUrl);
  if (repName) url.searchParams.set("repName", repName);
  return url.toString();
}

export function buildNominatimUserAgent(
  surface: "api" | "route" = "api",
): string {
  return `${marketConfig.app.productName}/1.0 (${marketConfig.vertical.label} ${surface}; ${marketConfig.geography.city}, ${marketConfig.geography.state})`;
}
