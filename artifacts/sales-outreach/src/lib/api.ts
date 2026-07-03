const API_BASE = "/api";

async function fetchAPI<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...options?.headers },
    ...options,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "Unknown error");
    throw new Error(`${res.status}: ${text}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

// --- Rep name (localStorage, no auth) ---
const REP_KEY = "rb_rep_name";
const REP_NAME_EVENT = "rb_rep_name_changed";

export function getRepName(): string {
  if (typeof window === "undefined") return "Erica";
  return localStorage.getItem(REP_KEY) || "Erica";
}

export function setRepName(name: string): void {
  localStorage.setItem(REP_KEY, name);
  window.dispatchEvent(new CustomEvent<string>(REP_NAME_EVENT, { detail: name }));
}

export function subscribeToRepName(listener: (name: string) => void): () => void {
  if (typeof window === "undefined") return () => undefined;

  const handleRepNameChanged = (event: Event) => {
    const nextName = event instanceof CustomEvent && typeof event.detail === "string"
      ? event.detail
      : getRepName();
    listener(nextName || "Erica");
  };

  const handleStorage = (event: StorageEvent) => {
    if (event.key === REP_KEY) {
      listener(event.newValue || "Erica");
    }
  };

  window.addEventListener(REP_NAME_EVENT, handleRepNameChanged as EventListener);
  window.addEventListener("storage", handleStorage);

  return () => {
    window.removeEventListener(REP_NAME_EVENT, handleRepNameChanged as EventListener);
    window.removeEventListener("storage", handleStorage);
  };
}

// Types
export interface Neighborhood {
  id: number;
  name: string;
  city: string;
  zip: string;
  county: string | null;
  startAddress: string | null;
  latitude: number | null;
  longitude: number | null;
  knockScore: number;
  scoreTier: string;
  yearBuiltAvg: number | null;
  isGas: boolean | null;
  ownerOccupancyPct: number | null;
  medianIncome: number | null;
  medianHomeValue: number | null;
  longOwnershipPct: number | null;
  roofScore: number | null;
  englishSpeakingPct: number | null;
  scoreBreakdown: string | null;
  lastKnockedAt: string | null;
  doorsKnocked: number;
  notes: string | null;
}

export interface RouteStop {
  stopOrder: number;
  driveTimeFromPrevMin: number | null;
  driveDistFromPrevMiles: number | null;
  neighborhood: Neighborhood;
}

export interface RoutePlan {
  id: number;
  repName: string;
  routeDate: string;
  status: string;
  stops: RouteStop[];
}

export interface HomeVisit {
  id: number;
  neighborhoodId: number;
  homeId: number | null;
  neighborhoodName?: string;
  repName: string | null;
  streetAddress: string | null;
  visitedAt: string;
  outcome: string;
  contactName: string | null;
  contactPhone: string | null;
  hvacAge: string | null;
  hvacBrand: string | null;
  hasGas: boolean | null;
  heareEligible: string | null;
  financingStatus: string | null;
  nextActionDate: string | null;
  notes: string | null;
  noteCount?: number;
}

export interface HomeTask {
  id: number;
  homeId: number;
  sourceVisitId?: number | null;
  repName?: string | null;
  taskType: string;
  status: string;
  title: string;
  details: string | null;
  dueAt: string | null;
  createdAt: string;
}

export interface HomeRecord {
  id: number;
  neighborhoodId: number;
  displayAddress: string;
  normalizedAddress: string;
  currentStatus: string;
  currentStatusUpdatedAt: string;
  lastVisitedAt: string | null;
  lastOutcome: string | null;
  bookedForAt: string | null;
  lastRepName: string | null;
  contactName: string | null;
  contactPhone: string | null;
  heareEligible: string | null;
  hasGas: boolean | null;
  hvacAge: string | null;
  latitude: number | null;
  longitude: number | null;
  notesSummary: string | null;
  neighborhoodName: string;
  openTask: HomeTask | null;
  openTaskCount: number;
}

export interface HomeDetail extends Omit<HomeRecord, "openTask" | "openTaskCount"> {
  tasks: HomeTask[];
  visits: HomeVisit[];
}

export interface VisitNote {
  id: number;
  homeVisitId: number;
  type: string;
  content: string | null;
  audioUrl: string | null;
  durationSeconds: number | null;
  createdAt: string;
}

export interface VisitMedia {
  id: number;
  homeVisitId: number;
  type: string;
  url: string;
  filename: string;
  caption: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  createdAt: string;
}

export interface VisitDetail extends Omit<HomeVisit, "notes"> {
  notes: VisitNote[];
  media: VisitMedia[];
}

// API functions
export const api = {
  // Neighborhoods
  getNeighborhoods: (params?: { zip?: string; minScore?: number; tier?: string }) => {
    const qs = new URLSearchParams();
    if (params?.zip) qs.set("zip", params.zip);
    if (params?.minScore != null) qs.set("minScore", String(params.minScore));
    if (params?.tier) qs.set("tier", params.tier);
    const q = qs.toString();
    return fetchAPI<Neighborhood[]>(`/neighborhoods${q ? `?${q}` : ""}`);
  },

  getNeighborhood: (id: number) => fetchAPI<Neighborhood & { visits: HomeVisit[] }>(`/neighborhoods/${id}`),

  getZips: () => fetchAPI<string[]>("/neighborhoods/meta/zips"),

  // Homes / board state
  getHomes: (params?: { neighborhoodId?: number; status?: string; repName?: string }) => {
    const qs = new URLSearchParams();
    if (params?.neighborhoodId != null) qs.set("neighborhoodId", String(params.neighborhoodId));
    if (params?.status) qs.set("status", params.status);
    if (params?.repName) qs.set("repName", params.repName);
    const q = qs.toString();
    return fetchAPI<HomeRecord[]>(`/homes${q ? `?${q}` : ""}`);
  },

  getHome: (id: number) => fetchAPI<HomeDetail>(`/homes/${id}`),

  // Routes
  getRoutes: (startDate: string, endDate?: string) => {
    const qs = new URLSearchParams({ startDate });
    if (endDate) qs.set("endDate", endDate);
    return fetchAPI<RoutePlan[]>(`/routes?${qs}`);
  },

  generateRoutes: (startDate: string, repName?: string) =>
    fetchAPI<RoutePlan[]>("/routes/generate", {
      method: "POST",
      body: JSON.stringify({ startDate, repName: repName || getRepName() }),
    }),

  updateRouteStatus: (id: number, status: string) =>
    fetchAPI<RoutePlan>(`/routes/${id}/status`, {
      method: "PUT",
      body: JSON.stringify({ status }),
    }),

  // Visits
  getVisits: (neighborhoodId?: number) => {
    const qs = neighborhoodId ? `?neighborhoodId=${neighborhoodId}` : "";
    return fetchAPI<HomeVisit[]>(`/visits${qs}`);
  },

  getVisitDetail: (id: number) => fetchAPI<VisitDetail>(`/visits/${id}`),

  createVisit: (data: Partial<HomeVisit> & { neighborhoodId: number }) =>
    fetchAPI<HomeVisit>("/visits", {
      method: "POST",
      body: JSON.stringify({ ...data, repName: getRepName() }),
    }),

  updateVisit: (id: number, data: Partial<HomeVisit>) =>
    fetchAPI<HomeVisit>(`/visits/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  deleteVisit: (id: number) =>
    fetchAPI<void>(`/visits/${id}`, { method: "DELETE" }),

  // Notes
  createNote: (visitId: number, content: string) =>
    fetchAPI(`/visits/${visitId}/notes`, {
      method: "POST",
      body: JSON.stringify({ type: "text", content }),
    }),

  getNotes: (visitId: number) => fetchAPI<VisitNote[]>(`/visits/${visitId}/notes`),

  // Media
  getMedia: (visitId: number) => fetchAPI<VisitMedia[]>(`/visits/${visitId}/media`),

  uploadMedia: (visitId: number, data: {
    type: "photo" | "audio";
    base64: string;
    filename: string;
    mimeType?: string;
    caption?: string;
  }) =>
    fetchAPI<VisitMedia>(`/visits/${visitId}/media/upload`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  // Home tasks
  updateHomeTask: (id: number, data: { status?: string; dueAt?: string | null }) =>
    fetchAPI<HomeTask>(`/home-tasks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  // Geocode
  geocode: (address: string) =>
    fetchAPI<{ latitude: number; longitude: number }>("/geocode", {
      method: "POST",
      body: JSON.stringify({ address }),
    }),

  reverseGeocode: (latitude: number, longitude: number) =>
    fetchAPI<{ address: string }>("/reverse-geocode", {
      method: "POST",
      body: JSON.stringify({ latitude, longitude }),
    }),
};
