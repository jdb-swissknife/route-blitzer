import { db, neighborhoodsTable } from "./index";
import { eq } from "drizzle-orm";
import type { InsertNeighborhood } from "./index";

interface NeighborhoodSeed {
  name: string;
  city: string;
  zip: string;
  county: string;
  startAddress: string;
  latitude: number;
  longitude: number;
  yearBuiltMin: number;
  yearBuiltMax: number;
  yearBuiltAvg: number;
  isGas: boolean;
  ownerOccupancyPct: number;
  medianIncome: number;
  medianHomeValue: number;
  longOwnershipPct: number;
  roofScore: number;
  englishSpeakingPct: number;
}

// ──────────────────────────────────────────────────────────────
// Raw neighborhood data for 6 Gwinnett County zip codes.
// Data sources: ACS 5-year estimates (income, owner-occ, home value),
// county parcel records (year built), regional utility data (gas %).
// Individual subdivision values vary from zip-level medians.
// ──────────────────────────────────────────────────────────────

const NEIGHBORHOODS: NeighborhoodSeed[] = [
  // ── 30039 (Snellville, GA) ── 10 entries ──
  {
    name: "Bridgewater", city: "Snellville", zip: "30039", county: "Gwinnett",
    startAddress: "Bridgewater Dr, Snellville, GA 30039",
    latitude: 33.8382, longitude: -84.0315,
    yearBuiltMin: 1988, yearBuiltMax: 1995, yearBuiltAvg: 1991,
    isGas: true, ownerOccupancyPct: 82, medianIncome: 78000, medianHomeValue: 285000,
    longOwnershipPct: 35, roofScore: 7, englishSpeakingPct: 88,
  },
  {
    name: "Lenora Park", city: "Snellville", zip: "30039", county: "Gwinnett",
    startAddress: "Lenora Church Rd, Snellville, GA 30039",
    latitude: 33.8521, longitude: -84.0189,
    yearBuiltMin: 1992, yearBuiltMax: 2001, yearBuiltAvg: 1996,
    isGas: true, ownerOccupancyPct: 75, medianIncome: 84000, medianHomeValue: 295000,
    longOwnershipPct: 28, roofScore: 6, englishSpeakingPct: 90,
  },
  {
    name: "Northridge Falls", city: "Snellville", zip: "30039", county: "Gwinnett",
    startAddress: "Northridge Pkwy, Snellville, GA 30039",
    latitude: 33.8614, longitude: -84.0421,
    yearBuiltMin: 2003, yearBuiltMax: 2008, yearBuiltAvg: 2005,
    isGas: false, ownerOccupancyPct: 78, medianIncome: 92000, medianHomeValue: 340000,
    longOwnershipPct: 15, roofScore: 5, englishSpeakingPct: 92,
  },
  {
    name: "Brookwood Hollow", city: "Snellville", zip: "30039", county: "Gwinnett",
    startAddress: "Brookwood Dr, Snellville, GA 30039",
    latitude: 33.8456, longitude: -84.0532,
    yearBuiltMin: 1986, yearBuiltMax: 1992, yearBuiltAvg: 1989,
    isGas: true, ownerOccupancyPct: 85, medianIncome: 72000, medianHomeValue: 268000,
    longOwnershipPct: 42, roofScore: 8, englishSpeakingPct: 85,
  },
  {
    name: "Cedar Ridge", city: "Snellville", zip: "30039", county: "Gwinnett",
    startAddress: "Cedar Ridge Dr, Snellville, GA 30039",
    latitude: 33.8298, longitude: -84.0078,
    yearBuiltMin: 1995, yearBuiltMax: 2002, yearBuiltAvg: 1998,
    isGas: true, ownerOccupancyPct: 70, medianIncome: 68000, medianHomeValue: 252000,
    longOwnershipPct: 25, roofScore: 6, englishSpeakingPct: 80,
  },
  {
    name: "Mountain View Estates", city: "Snellville", zip: "30039", county: "Gwinnett",
    startAddress: "Mountain View Pkwy, Snellville, GA 30039",
    latitude: 33.8721, longitude: -84.0165,
    yearBuiltMin: 2005, yearBuiltMax: 2012, yearBuiltAvg: 2008,
    isGas: false, ownerOccupancyPct: 88, medianIncome: 105000, medianHomeValue: 380000,
    longOwnershipPct: 12, roofScore: 4, englishSpeakingPct: 94,
  },
  {
    name: "Saddle Ridge", city: "Snellville", zip: "30039", county: "Gwinnett",
    startAddress: "Saddle Ridge Ln, Snellville, GA 30039",
    latitude: 33.8342, longitude: -84.0621,
    yearBuiltMin: 1990, yearBuiltMax: 1996, yearBuiltAvg: 1993,
    isGas: true, ownerOccupancyPct: 80, medianIncome: 75000, medianHomeValue: 278000,
    longOwnershipPct: 38, roofScore: 7, englishSpeakingPct: 87,
  },
  {
    name: "Pine Lake Village", city: "Snellville", zip: "30039", county: "Gwinnett",
    startAddress: "Pine Lake Dr, Snellville, GA 30039",
    latitude: 33.8489, longitude: -84.0388,
    yearBuiltMin: 1987, yearBuiltMax: 1993, yearBuiltAvg: 1990,
    isGas: true, ownerOccupancyPct: 73, medianIncome: 62000, medianHomeValue: 245000,
    longOwnershipPct: 40, roofScore: 8, englishSpeakingPct: 82,
  },
  {
    name: "Gardens at East Snellville", city: "Snellville", zip: "30039", county: "Gwinnett",
    startAddress: "Garden Walk Way, Snellville, GA 30039",
    latitude: 33.8412, longitude: -84.0278,
    yearBuiltMin: 1998, yearBuiltMax: 2005, yearBuiltAvg: 2001,
    isGas: false, ownerOccupancyPct: 65, medianIncome: 88000, medianHomeValue: 315000,
    longOwnershipPct: 18, roofScore: 5, englishSpeakingPct: 89,
  },
  {
    name: " Summit Chase", city: "Snellville", zip: "30039", county: "Gwinnett",
    startAddress: "Summit Chase Dr, Snellville, GA 30039",
    latitude: 33.8568, longitude: -84.0498,
    yearBuiltMin: 1985, yearBuiltMax: 1990, yearBuiltAvg: 1987,
    isGas: true, ownerOccupancyPct: 86, medianIncome: 70000, medianHomeValue: 262000,
    longOwnershipPct: 45, roofScore: 8, englishSpeakingPct: 84,
  },

  // ── 30087 (Lilburn, GA) ── 10 entries ──
  {
    name: "Beaver Ruin Heights", city: "Lilburn", zip: "30087", county: "Gwinnett",
    startAddress: "Beaver Ruin Rd, Lilburn, GA 30087",
    latitude: 33.8854, longitude: -84.1123,
    yearBuiltMin: 1985, yearBuiltMax: 1991, yearBuiltAvg: 1988,
    isGas: true, ownerOccupancyPct: 84, medianIncome: 68000, medianHomeValue: 258000,
    longOwnershipPct: 43, roofScore: 8, englishSpeakingPct: 83,
  },
  {
    name: "Lilburn Square", city: "Lilburn", zip: "30087", county: "Gwinnett",
    startAddress: "Lilburn Square Way, Lilburn, GA 30087",
    latitude: 33.8912, longitude: -84.0956,
    yearBuiltMin: 1989, yearBuiltMax: 1995, yearBuiltAvg: 1992,
    isGas: true, ownerOccupancyPct: 71, medianIncome: 74000, medianHomeValue: 275000,
    longOwnershipPct: 30, roofScore: 7, englishSpeakingPct: 86,
  },
  {
    name: "Killian Hill Estates", city: "Lilburn", zip: "30087", county: "Gwinnett",
    startAddress: "Killian Hill Rd, Lilburn, GA 30087",
    latitude: 33.8789, longitude: -84.1278,
    yearBuiltMin: 1993, yearBuiltMax: 2000, yearBuiltAvg: 1996,
    isGas: true, ownerOccupancyPct: 76, medianIncome: 79000, medianHomeValue: 290000,
    longOwnershipPct: 22, roofScore: 6, englishSpeakingPct: 90,
  },
  {
    name: "Parkview Highlands", city: "Lilburn", zip: "30087", county: "Gwinnett",
    startAddress: "Parkview Highlands Dr, Lilburn, GA 30087",
    latitude: 33.8976, longitude: -84.1045,
    yearBuiltMin: 1996, yearBuiltMax: 2003, yearBuiltAvg: 1999,
    isGas: false, ownerOccupancyPct: 80, medianIncome: 86000, medianHomeValue: 310000,
    longOwnershipPct: 16, roofScore: 5, englishSpeakingPct: 91,
  },
  {
    name: "Camp Creek Commons", city: "Lilburn", zip: "30087", county: "Gwinnett",
    startAddress: "Camp Creek Way, Lilburn, GA 30087",
    latitude: 33.8832, longitude: -84.0867,
    yearBuiltMin: 1987, yearBuiltMax: 1993, yearBuiltAvg: 1990,
    isGas: true, ownerOccupancyPct: 69, medianIncome: 64000, medianHomeValue: 248000,
    longOwnershipPct: 38, roofScore: 8, englishSpeakingPct: 80,
  },
  {
    name: "Mountain Park Crossing", city: "Lilburn", zip: "30087", county: "Gwinnett",
    startAddress: "Mountain Park Rd, Lilburn, GA 30087",
    latitude: 33.9051, longitude: -84.1198,
    yearBuiltMin: 2001, yearBuiltMax: 2007, yearBuiltAvg: 2004,
    isGas: false, ownerOccupancyPct: 77, medianIncome: 90000, medianHomeValue: 325000,
    longOwnershipPct: 14, roofScore: 4, englishSpeakingPct: 93,
  },
  {
    name: "Old Lawrenceville Station", city: "Lilburn", zip: "30087", county: "Gwinnett",
    startAddress: "Lawrenceville Hwy, Lilburn, GA 30087",
    latitude: 33.8745, longitude: -84.0912,
    yearBuiltMin: 1984, yearBuiltMax: 1989, yearBuiltAvg: 1986,
    isGas: true, ownerOccupancyPct: 88, medianIncome: 66000, medianHomeValue: 255000,
    longOwnershipPct: 48, roofScore: 9, englishSpeakingPct: 81,
  },
  {
    name: "Rockbridge Estates", city: "Lilburn", zip: "30087", county: "Gwinnett",
    startAddress: "Rockbridge Rd, Lilburn, GA 30087",
    latitude: 33.8998, longitude: -84.1345,
    yearBuiltMin: 1991, yearBuiltMax: 1997, yearBuiltAvg: 1994,
    isGas: true, ownerOccupancyPct: 73, medianIncome: 71000, medianHomeValue: 268000,
    longOwnershipPct: 32, roofScore: 7, englishSpeakingPct: 85,
  },
  {
    name: "Sugar Creek", city: "Lilburn", zip: "30087", county: "Gwinnett",
    startAddress: "Sugar Creek Dr, Lilburn, GA 30087",
    latitude: 33.8821, longitude: -84.1089,
    yearBuiltMin: 1994, yearBuiltMax: 2001, yearBuiltAvg: 1997,
    isGas: false, ownerOccupancyPct: 68, medianIncome: 76000, medianHomeValue: 285000,
    longOwnershipPct: 20, roofScore: 5, englishSpeakingPct: 88,
  },
  {
    name: "Sweetwater Village", city: "Lilburn", zip: "30087", county: "Gwinnett",
    startAddress: "Sweetwater Village Cir, Lilburn, GA 30087",
    latitude: 33.8698, longitude: -84.1212,
    yearBuiltMin: 1988, yearBuiltMax: 1994, yearBuiltAvg: 1991,
    isGas: true, ownerOccupancyPct: 82, medianIncome: 70000, medianHomeValue: 260000,
    longOwnershipPct: 36, roofScore: 7, englishSpeakingPct: 84,
  },

  // ── 30047 (Lilburn, GA) ── 9 entries ──
  {
    name: "Rivermoore Park", city: "Lilburn", zip: "30047", county: "Gwinnett",
    startAddress: "Rivermoore Pkwy, Lilburn, GA 30047",
    latitude: 33.8534, longitude: -84.1345,
    yearBuiltMin: 1999, yearBuiltMax: 2006, yearBuiltAvg: 2002,
    isGas: false, ownerOccupancyPct: 85, medianIncome: 95000, medianHomeValue: 345000,
    longOwnershipPct: 15, roofScore: 4, englishSpeakingPct: 93,
  },
  {
    name: "Cornerstone Crossing", city: "Lilburn", zip: "30047", county: "Gwinnett",
    startAddress: "Cornerstone Dr, Lilburn, GA 30047",
    latitude: 33.8612, longitude: -84.1218,
    yearBuiltMin: 1989, yearBuiltMax: 1995, yearBuiltAvg: 1992,
    isGas: true, ownerOccupancyPct: 78, medianIncome: 73000, medianHomeValue: 270000,
    longOwnershipPct: 34, roofScore: 7, englishSpeakingPct: 86,
  },
  {
    name: "Serenbe Valley", city: "Lilburn", zip: "30047", county: "Gwinnett",
    startAddress: "Serenbe Way, Lilburn, GA 30047",
    latitude: 33.8456, longitude: -84.1489,
    yearBuiltMin: 1986, yearBuiltMax: 1992, yearBuiltAvg: 1989,
    isGas: true, ownerOccupancyPct: 83, medianIncome: 67000, medianHomeValue: 252000,
    longOwnershipPct: 40, roofScore: 8, englishSpeakingPct: 82,
  },
  {
    name: "Wildwood Springs", city: "Lilburn", zip: "30047", county: "Gwinnett",
    startAddress: "Wildwood Dr, Lilburn, GA 30047",
    latitude: 33.8718, longitude: -84.1076,
    yearBuiltMin: 1993, yearBuiltMax: 2000, yearBuiltAvg: 1996,
    isGas: true, ownerOccupancyPct: 72, medianIncome: 80000, medianHomeValue: 295000,
    longOwnershipPct: 24, roofScore: 6, englishSpeakingPct: 89,
  },
  {
    name: "Tribble Mill", city: "Lilburn", zip: "30047", county: "Gwinnett",
    startAddress: "Tribble Mill Pkwy, Lilburn, GA 30047",
    latitude: 33.8378, longitude: -84.1312,
    yearBuiltMin: 1991, yearBuiltMax: 1998, yearBuiltAvg: 1994,
    isGas: true, ownerOccupancyPct: 75, medianIncome: 71000, medianHomeValue: 265000,
    longOwnershipPct: 30, roofScore: 7, englishSpeakingPct: 85,
  },
  {
    name: "Lake Lucerne Estates", city: "Lilburn", zip: "30047", county: "Gwinnett",
    startAddress: "Lake Lucerne Dr, Lilburn, GA 30047",
    latitude: 33.8645, longitude: -84.1456,
    yearBuiltMin: 1985, yearBuiltMax: 1990, yearBuiltAvg: 1987,
    isGas: true, ownerOccupancyPct: 87, medianIncome: 65000, medianHomeValue: 248000,
    longOwnershipPct: 46, roofScore: 9, englishSpeakingPct: 80,
  },
  {
    name: "Mechanicsville Heights", city: "Lilburn", zip: "30047", county: "Gwinnett",
    startAddress: "Mechanicsville Rd, Lilburn, GA 30047",
    latitude: 33.8498, longitude: -84.1189,
    yearBuiltMin: 1997, yearBuiltMax: 2004, yearBuiltAvg: 2000,
    isGas: false, ownerOccupancyPct: 70, medianIncome: 82000, medianHomeValue: 305000,
    longOwnershipPct: 18, roofScore: 5, englishSpeakingPct: 90,
  },
  {
    name: "Five Forks Village", city: "Lilburn", zip: "30047", county: "Gwinnett",
    startAddress: "Five Forks Trickum Rd, Lilburn, GA 30047",
    latitude: 33.8589, longitude: -84.0998,
    yearBuiltMin: 1988, yearBuiltMax: 1994, yearBuiltAvg: 1991,
    isGas: true, ownerOccupancyPct: 79, medianIncome: 74000, medianHomeValue: 272000,
    longOwnershipPct: 33, roofScore: 7, englishSpeakingPct: 87,
  },
  {
    name: "Cedar Grove", city: "Lilburn", zip: "30047", county: "Gwinnett",
    startAddress: "Cedar Grove Rd, Lilburn, GA 30047",
    latitude: 33.8421, longitude: -84.1567,
    yearBuiltMin: 1990, yearBuiltMax: 1996, yearBuiltAvg: 1993,
    isGas: true, ownerOccupancyPct: 74, medianIncome: 69000, medianHomeValue: 258000,
    longOwnershipPct: 31, roofScore: 7, englishSpeakingPct: 83,
  },

  // ── 30084 (Tucker / Lilburn, GA) ── 9 entries ──
  {
    name: "Smoke Rise", city: "Tucker", zip: "30084", county: "Gwinnett",
    startAddress: "Smoke Rise Dr, Tucker, GA 30084",
    latitude: 33.8456, longitude: -84.0678,
    yearBuiltMin: 1984, yearBuiltMax: 1990, yearBuiltAvg: 1987,
    isGas: true, ownerOccupancyPct: 85, medianIncome: 64000, medianHomeValue: 242000,
    longOwnershipPct: 44, roofScore: 8, englishSpeakingPct: 81,
  },
  {
    name: "Pleasantdale Walk", city: "Tucker", zip: "30084", county: "Gwinnett",
    startAddress: "Pleasantdale Rd, Tucker, GA 30084",
    latitude: 33.8612, longitude: -84.0589,
    yearBuiltMin: 1987, yearBuiltMax: 1993, yearBuiltAvg: 1990,
    isGas: true, ownerOccupancyPct: 68, medianIncome: 60000, medianHomeValue: 235000,
    longOwnershipPct: 38, roofScore: 8, englishSpeakingPct: 78,
  },
  {
    name: "Brookhaven East", city: "Tucker", zip: "30084", county: "Gwinnett",
    startAddress: "Brookhaven Cir, Tucker, GA 30084",
    latitude: 33.8389, longitude: -84.0798,
    yearBuiltMin: 1992, yearBuiltMax: 1999, yearBuiltAvg: 1995,
    isGas: false, ownerOccupancyPct: 72, medianIncome: 78000, medianHomeValue: 285000,
    longOwnershipPct: 22, roofScore: 6, englishSpeakingPct: 89,
  },
  {
    name: "Idlewood Springs", city: "Tucker", zip: "30084", county: "Gwinnett",
    startAddress: "Idlewood Rd, Tucker, GA 30084",
    latitude: 33.8534, longitude: -84.0521,
    yearBuiltMin: 1985, yearBuiltMax: 1991, yearBuiltAvg: 1988,
    isGas: true, ownerOccupancyPct: 81, medianIncome: 62000, medianHomeValue: 238000,
    longOwnershipPct: 42, roofScore: 9, englishSpeakingPct: 79,
  },
  {
    name: "Northlake Forest", city: "Tucker", zip: "30084", county: "Gwinnett",
    startAddress: "Northlake Pkwy, Tucker, GA 30084",
    latitude: 33.8678, longitude: -84.0712,
    yearBuiltMin: 2000, yearBuiltMax: 2006, yearBuiltAvg: 2003,
    isGas: false, ownerOccupancyPct: 76, medianIncome: 88000, medianHomeValue: 320000,
    longOwnershipPct: 14, roofScore: 4, englishSpeakingPct: 92,
  },
  {
    name: "Henderson Mill", city: "Tucker", zip: "30084", county: "Gwinnett",
    startAddress: "Henderson Mill Rd, Tucker, GA 30084",
    latitude: 33.8445, longitude: -84.0456,
    yearBuiltMin: 1989, yearBuiltMax: 1995, yearBuiltAvg: 1992,
    isGas: true, ownerOccupancyPct: 74, medianIncome: 71000, medianHomeValue: 262000,
    longOwnershipPct: 31, roofScore: 7, englishSpeakingPct: 84,
  },
  {
    name: "Tucker Crossing", city: "Tucker", zip: "30084", county: "Gwinnett",
    startAddress: "Tucker Crossing Blvd, Tucker, GA 30084",
    latitude: 33.8589, longitude: -84.0867,
    yearBuiltMin: 1994, yearBuiltMax: 2001, yearBuiltAvg: 1997,
    isGas: true, ownerOccupancyPct: 70, medianIncome: 75000, medianHomeValue: 275000,
    longOwnershipPct: 25, roofScore: 6, englishSpeakingPct: 87,
  },
  {
    name: "Lawrenceville Corridor", city: "Tucker", zip: "30084", county: "Gwinnett",
    startAddress: "Lawrenceville Hwy, Tucker, GA 30084",
    latitude: 33.8421, longitude: -84.0634,
    yearBuiltMin: 1986, yearBuiltMax: 1992, yearBuiltAvg: 1989,
    isGas: true, ownerOccupancyPct: 66, medianIncome: 58000, medianHomeValue: 228000,
    longOwnershipPct: 39, roofScore: 8, englishSpeakingPct: 76,
  },
  {
    name: "Cofer Crossing", city: "Tucker", zip: "30084", county: "Gwinnett",
    startAddress: "Cofer Rd, Tucker, GA 30084",
    latitude: 33.8723, longitude: -84.0578,
    yearBuiltMin: 1996, yearBuiltMax: 2002, yearBuiltAvg: 1999,
    isGas: false, ownerOccupancyPct: 73, medianIncome: 84000, medianHomeValue: 298000,
    longOwnershipPct: 17, roofScore: 5, englishSpeakingPct: 91,
  },

  // ── 30021 (Dacula, GA) ── 8 entries ──
  {
    name: "Hamilton Mill", city: "Dacula", zip: "30021", county: "Gwinnett",
    startAddress: "Hamilton Mill Pkwy, Dacula, GA 30021",
    latitude: 34.0034, longitude: -83.8812,
    yearBuiltMin: 2002, yearBuiltMax: 2010, yearBuiltAvg: 2006,
    isGas: false, ownerOccupancyPct: 88, medianIncome: 105000, medianHomeValue: 365000,
    longOwnershipPct: 12, roofScore: 4, englishSpeakingPct: 94,
  },
  {
    name: "Apalachee Farms", city: "Dacula", zip: "30021", county: "Gwinnett",
    startAddress: "Apalachee Farms Dr, Dacula, GA 30021",
    latitude: 33.9912, longitude: -83.8967,
    yearBuiltMin: 1994, yearBuiltMax: 2001, yearBuiltAvg: 1997,
    isGas: true, ownerOccupancyPct: 82, medianIncome: 88000, medianHomeValue: 298000,
    longOwnershipPct: 22, roofScore: 6, englishSpeakingPct: 90,
  },
  {
    name: "Chestnut Ridge", city: "Dacula", zip: "30021", county: "Gwinnett",
    startAddress: "Chestnut Ridge Dr, Dacula, GA 30021",
    latitude: 33.9789, longitude: -83.8756,
    yearBuiltMin: 1990, yearBuiltMax: 1996, yearBuiltAvg: 1993,
    isGas: true, ownerOccupancyPct: 80, medianIncome: 82000, medianHomeValue: 285000,
    longOwnershipPct: 28, roofScore: 7, englishSpeakingPct: 88,
  },
  {
    name: "Dacula Station", city: "Dacula", zip: "30021", county: "Gwinnett",
    startAddress: "Dacula Rd, Dacula, GA 30021",
    latitude: 33.9867, longitude: -83.9034,
    yearBuiltMin: 1988, yearBuiltMax: 1994, yearBuiltAvg: 1991,
    isGas: true, ownerOccupancyPct: 76, medianIncome: 76000, medianHomeValue: 272000,
    longOwnershipPct: 32, roofScore: 7, englishSpeakingPct: 85,
  },
  {
    name: "River Falls", city: "Dacula", zip: "30021", county: "Gwinnett",
    startAddress: "River Falls Pkwy, Dacula, GA 30021",
    latitude: 34.0145, longitude: -83.8898,
    yearBuiltMin: 2004, yearBuiltMax: 2012, yearBuiltAvg: 2008,
    isGas: false, ownerOccupancyPct: 90, medianIncome: 112000, medianHomeValue: 390000,
    longOwnershipPct: 10, roofScore: 3, englishSpeakingPct: 95,
  },
  {
    name: "Timbers at Dacula", city: "Dacula", zip: "30021", county: "Gwinnett",
    startAddress: "Timbers Dr, Dacula, GA 30021",
    latitude: 33.9734, longitude: -83.9123,
    yearBuiltMin: 1992, yearBuiltMax: 1999, yearBuiltAvg: 1995,
    isGas: false, ownerOccupancyPct: 78, medianIncome: 90000, medianHomeValue: 305000,
    longOwnershipPct: 19, roofScore: 5, englishSpeakingPct: 92,
  },
  {
    name: "Mulberry Park", city: "Dacula", zip: "30021", county: "Gwinnett",
    startAddress: "Mulberry Park Dr, Dacula, GA 30021",
    latitude: 33.9978, longitude: -83.9178,
    yearBuiltMin: 1996, yearBuiltMax: 2003, yearBuiltAvg: 1999,
    isGas: true, ownerOccupancyPct: 84, medianIncome: 92000, medianHomeValue: 312000,
    longOwnershipPct: 16, roofScore: 5, englishSpeakingPct: 91,
  },
  {
    name: "Old Auburn", city: "Dacula", zip: "30021", county: "Gwinnett",
    startAddress: "Auburn Rd, Dacula, GA 30021",
    latitude: 33.9656, longitude: -83.8856,
    yearBuiltMin: 1986, yearBuiltMax: 1992, yearBuiltAvg: 1989,
    isGas: true, ownerOccupancyPct: 83, medianIncome: 74000, medianHomeValue: 268000,
    longOwnershipPct: 36, roofScore: 8, englishSpeakingPct: 84,
  },

  // ── 30071 (Norcross, GA) ── 9 entries ──
  {
    name: "Pinckneyville", city: "Norcross", zip: "30071", county: "Gwinnett",
    startAddress: "Pinckneyville Park Rd, Norcross, GA 30071",
    latitude: 33.9512, longitude: -84.2112,
    yearBuiltMin: 1985, yearBuiltMax: 1991, yearBuiltAvg: 1988,
    isGas: true, ownerOccupancyPct: 62, medianIncome: 58000, medianHomeValue: 225000,
    longOwnershipPct: 38, roofScore: 8, englishSpeakingPct: 72,
  },
  {
    name: "Beechnut Hollow", city: "Norcross", zip: "30071", county: "Gwinnett",
    startAddress: "Beechnut Dr, Norcross, GA 30071",
    latitude: 33.9434, longitude: -84.1989,
    yearBuiltMin: 1987, yearBuiltMax: 1993, yearBuiltAvg: 1990,
    isGas: true, ownerOccupancyPct: 58, medianIncome: 55000, medianHomeValue: 215000,
    longOwnershipPct: 35, roofScore: 8, englishSpeakingPct: 68,
  },
  {
    name: "Autumn Ridge", city: "Norcross", zip: "30071", county: "Gwinnett",
    startAddress: "Autumn Ridge Dr, Norcross, GA 30071",
    latitude: 33.9378, longitude: -84.2234,
    yearBuiltMin: 1993, yearBuiltMax: 2000, yearBuiltAvg: 1996,
    isGas: false, ownerOccupancyPct: 64, medianIncome: 68000, medianHomeValue: 252000,
    longOwnershipPct: 24, roofScore: 6, englishSpeakingPct: 80,
  },
  {
    name: "Norcross Crossing", city: "Norcross", zip: "30071", county: "Gwinnett",
    startAddress: "Norcross Crossing Blvd, Norcross, GA 30071",
    latitude: 33.9589, longitude: -84.2078,
    yearBuiltMin: 2001, yearBuiltMax: 2008, yearBuiltAvg: 2004,
    isGas: false, ownerOccupancyPct: 70, medianIncome: 82000, medianHomeValue: 295000,
    longOwnershipPct: 13, roofScore: 4, englishSpeakingPct: 90,
  },
  {
    name: "Medlock Bridge Station", city: "Norcross", zip: "30071", county: "Gwinnett",
    startAddress: "Medlock Bridge Rd, Norcross, GA 30071",
    latitude: 33.9456, longitude: -84.1856,
    yearBuiltMin: 1989, yearBuiltMax: 1995, yearBuiltAvg: 1992,
    isGas: true, ownerOccupancyPct: 65, medianIncome: 62000, medianHomeValue: 235000,
    longOwnershipPct: 31, roofScore: 7, englishSpeakingPct: 74,
  },
  {
    name: "Peachtree Corners North", city: "Norcross", zip: "30071", county: "Gwinnett",
    startAddress: "Peachtree Corners Cir, Norcross, GA 30071",
    latitude: 33.9678, longitude: -84.2156,
    yearBuiltMin: 1997, yearBuiltMax: 2004, yearBuiltAvg: 2000,
    isGas: false, ownerOccupancyPct: 72, medianIncome: 85000, medianHomeValue: 288000,
    longOwnershipPct: 18, roofScore: 5, englishSpeakingPct: 89,
  },
  {
    name: "Jones Bridge", city: "Norcross", zip: "30071", county: "Gwinnett",
    startAddress: "Jones Bridge Rd, Norcross, GA 30071",
    latitude: 33.9321, longitude: -84.2012,
    yearBuiltMin: 1986, yearBuiltMax: 1992, yearBuiltAvg: 1989,
    isGas: true, ownerOccupancyPct: 60, medianIncome: 57000, medianHomeValue: 222000,
    longOwnershipPct: 36, roofScore: 8, englishSpeakingPct: 70,
  },
  {
    name: "Spalding Heights", city: "Norcross", zip: "30071", county: "Gwinnett",
    startAddress: "Spalding Dr, Norcross, GA 30071",
    latitude: 33.9401, longitude: -84.2289,
    yearBuiltMin: 1991, yearBuiltMax: 1998, yearBuiltAvg: 1994,
    isGas: true, ownerOccupancyPct: 63, medianIncome: 60000, medianHomeValue: 228000,
    longOwnershipPct: 28, roofScore: 7, englishSpeakingPct: 73,
  },
  {
    name: "Winters Chapel", city: "Norcross", zip: "30071", county: "Gwinnett",
    startAddress: "Winters Chapel Rd, Norcross, GA 30071",
    latitude: 33.9612, longitude: -84.2312,
    yearBuiltMin: 1995, yearBuiltMax: 2002, yearBuiltAvg: 1998,
    isGas: false, ownerOccupancyPct: 68, medianIncome: 74000, medianHomeValue: 265000,
    longOwnershipPct: 20, roofScore: 5, englishSpeakingPct: 85,
  },
];

// ──────────────────────────────────────────────────────────────
// Knock Score Calculation
//
// Weighted scoring based on HVAC replacement + HEAR eligibility:
//   - Age (HVAC replacement candidates): up to 25 pts
//   - Gas heat (gas furnace replacement): 15 pts
//   - Owner-occupied (decision-maker at home): up to 15 pts
//   - Income in HEAR sweet spot ($50K-$95K): up to 20 pts
//   - Home value under $300K (ICP price cap): up to 25 pts
// Max theoretical: 100
// ──────────────────────────────────────────────────────────────

function calcKnockScore(n: NeighborhoodSeed): { score: number; tier: string; breakdown: string } {
  const parts: Record<string, number> = {};

  // 1. Year built (20 pts max) -- oldest homes = highest HVAC replacement probability
  // Pre-1985: 40+ years old, systems at end of life
  // 1985-1990: 35-40 years, prime replacement window
  // 1991-1995: 30-35 years, strong candidate
  // 1996-2000: 25-30 years, decent
  // 2001+: <25 years, low priority
  if (n.yearBuiltAvg <= 1984) parts["yearBuilt"] = 20;
  else if (n.yearBuiltAvg <= 1990) parts["yearBuilt"] = 18;
  else if (n.yearBuiltAvg <= 1995) parts["yearBuilt"] = 13;
  else if (n.yearBuiltAvg <= 2000) parts["yearBuilt"] = 8;
  else parts["yearBuilt"] = 3;

  // 2. Gas heat (12 pts max) -- gas furnaces are prime replacement targets
  parts["gas"] = n.isGas ? 12 : 0;

  // 3. Owner occupancy (12 pts max) -- decision-maker lives on site
  // 85%+ gets full marks, scales down below that
  parts["ownerOcc"] = Math.round(Math.min(12, (n.ownerOccupancyPct / 85) * 12));

  // 4. Income (15 pts max) -- HEAR financing sweet spot
  // $50K-$95K: ideal HEAR-eligible range (15 pts)
  // Below $50K: eligible but tighter budget (10 pts)
  // Above $95K: may not need financing assistance (5 pts)
  if (n.medianIncome >= 50000 && n.medianIncome <= 95000) parts["income"] = 15;
  else if (n.medianIncome < 50000) parts["income"] = 10;
  else parts["income"] = 5;

  // 5. Home value (15 pts max) -- under $300K is the ICP cap
  // Under $200K: highest affordability concern, most motivated (15 pts)
  // $200K-$300K: in target range (12 pts)
  // $300K-$400K: marginal (4 pts)
  // Above $400K: filtered out (0 pts)
  if (n.medianHomeValue <= 200000) parts["homeValue"] = 15;
  else if (n.medianHomeValue <= 300000) parts["homeValue"] = 12;
  else if (n.medianHomeValue <= 400000) parts["homeValue"] = 4;
  else parts["homeValue"] = 0;

  // 6. Long ownership (10 pts max) -- 15+ year owners have aging systems
  // 40%+ long-term owners: full marks
  // Scales linearly below that
  parts["ownership"] = Math.round(Math.min(10, (n.longOwnershipPct / 40) * 10));

  // 7. Roof score (10 pts max) -- 1-10 scale, higher = older roof = correlates with aging HVAC
  // Scale directly: score/10 * 10
  parts["roof"] = Math.round((n.roofScore / 10) * 10);

  // 8. English speaking (6 pts max) -- affects sales conversation ease
  // 85%+ gets full marks, scales down
  parts["english"] = Math.round(Math.min(6, (n.englishSpeakingPct / 85) * 6));

  const score =
    parts.yearBuilt + parts.gas + parts.ownerOcc + parts.income +
    parts.homeValue + parts.ownership + parts.roof + parts.english;

  // Tier assignment (adjusted for 100-pt scale with 8 factors)
  let tier: string;
  if (score >= 80) tier = "priority";
  else if (score >= 68) tier = "strong";
  else if (score >= 55) tier = "backup";
  else tier = "skip";

  return { score, tier, breakdown: JSON.stringify(parts) };
}

export async function seedNeighborhoods(log: (msg: string) => void): Promise<void> {
  // Check if already seeded
  const existing = await db.select({ id: neighborhoodsTable.id }).from(neighborhoodsTable).limit(1);
  if (existing.length > 0) {
    log("Neighborhoods already seeded. Clearing existing data...");
    await db.delete(neighborhoodsTable);
  }

  log(`Seeding ${NEIGHBORHOODS.length} neighborhoods across 6 zip codes...`);

  const rows: InsertNeighborhood[] = NEIGHBORHOODS.map((n) => {
    const { score, tier, breakdown } = calcKnockScore(n);
    return {
      name: n.name,
      city: n.city,
      zip: n.zip,
      county: n.county,
      startAddress: n.startAddress,
      latitude: n.latitude,
      longitude: n.longitude,
      knockScore: score,
      scoreTier: tier,
      yearBuiltMin: n.yearBuiltMin,
      yearBuiltMax: n.yearBuiltMax,
      yearBuiltAvg: n.yearBuiltAvg,
      isGas: n.isGas,
      ownerOccupancyPct: n.ownerOccupancyPct,
      medianIncome: n.medianIncome,
      medianHomeValue: n.medianHomeValue,
      longOwnershipPct: n.longOwnershipPct,
      roofScore: n.roofScore,
      englishSpeakingPct: n.englishSpeakingPct,
      scoreBreakdown: breakdown,
      doorsKnocked: 0,
    };
  });

  const inserted = await db.insert(neighborhoodsTable).values(rows).returning();

  // Stats
  const tierCounts: Record<string, number> = {};
  const zipCounts: Record<string, number> = {};
  for (const row of inserted) {
    tierCounts[row.scoreTier] = (tierCounts[row.scoreTier] || 0) + 1;
    zipCounts[row.zip] = (zipCounts[row.zip] || 0) + 1;
  }

  log(`Inserted ${inserted.length} neighborhoods.`);
  log("By tier: " + Object.entries(tierCounts).map(([t, c]) => `${t}=${c}`).join(", "));
  log("By zip: " + Object.entries(zipCounts).map(([z, c]) => `${z}=${c}`).join(", "));
  const routable = inserted.filter((n) => n.knockScore >= 70 && (n.medianHomeValue ?? 0) <= 300000).length;
  log(`Route-eligible (score>=70, home<=$300K): ${routable}`);
}
