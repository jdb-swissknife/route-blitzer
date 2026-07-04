#!/usr/bin/env python3
"""
Rescore ALL neighborhoods with the 8-factor parcel-over-tract model.

Reads ACS tract data and parcel data from JSON files, joins to neighborhoods
by subdivision name, and updates knock_score/score_tier/score_breakdown.

Usage:
  python3 scripts/rescore-8factor.py
"""
import json, os, glob, subprocess, sys

PROJECT = "/root/projects/route-blitzer"
ACS_DIR = os.path.join(PROJECT, "data/acs-tract-data")
PARCEL_DIR = os.path.join(PROJECT, "data/parcel-subdivision-pilot")
DB_ENV = os.environ.copy()
DB_ENV["PGDATABASE"] = "route_blitzer"
DB_ENV["PGHOST"] = "/var/run/postgresql"

def psql_query(sql):
    """Run a SELECT and return rows as list of dicts."""
    result = subprocess.run(
        ["psql", "-t", "-A", "-F", "|", "-c", sql],
        capture_output=True, text=True, env=DB_ENV
    )
    if result.returncode != 0:
        raise RuntimeError(f"psql error: {result.stderr}")
    rows = []
    for line in result.stdout.strip().split("\n"):
        if not line:
            continue
        parts = line.split("|")
        rows.append(parts)
    return rows

def psql_exec(sql):
    """Execute a SQL statement."""
    result = subprocess.run(
        ["psql", "-c", sql],
        capture_output=True, text=True, env=DB_ENV
    )
    if result.returncode != 0:
        raise RuntimeError(f"psql error: {result.stderr}")

def load_acs():
    """Load all ACS files: returns (subdivision_to_tract, tract_data)."""
    s2t = {}
    tracts = {}
    patterns = ["dekalb-*-acs.json", "gwinnett-*-acs.json"]
    for pattern in patterns:
        for f in sorted(glob.glob(os.path.join(ACS_DIR, pattern))):
            data = json.load(open(f))
            for name, fips in data.get("subdivisionTracts", {}).items():
                s2t[name] = fips
            for fips, tract in data.get("tracts", {}).items():
                if fips not in tracts:
                    tracts[fips] = tract
    return s2t, tracts

def load_parcel_counts():
    """Load parcel counts per subdivision name from all parcel files."""
    counts = {}
    patterns = ["dekalb-*.parcels.json", "gwinnett-*.parcels.json"]
    for pattern in patterns:
        for f in sorted(glob.glob(os.path.join(PARCEL_DIR, pattern))):
            data = json.load(open(f))
            for p in data.get("parcels", []):
                name = p.get("subdivisionName", "")
                counts[name] = counts.get(name, 0) + 1
    return counts

def score_owner_occ(pct):
    if pct is None:
        return 0
    return 20 if pct >= 80 else round((pct / 80) * 20)

def score_home_value(val):
    if val is None or val <= 0:
        return 0
    if val < 200000: return 15
    if val < 300000: return 12
    if val < 400000: return 5
    return 0

def score_door_volume(count):
    return 10 if count >= 40 else round((count / 40) * 10)

def score_tier(total):
    if total >= 80: return "priority"
    if total >= 68: return "strong"
    if total >= 55: return "backup"
    return "skip"

def main():
    s2t, tracts = load_acs()
    parcel_counts = load_parcel_counts()
    print(f"Loaded {len(s2t)} subdivision-tract mappings, {len(tracts)} tracts, {len(parcel_counts)} subdivision parcel counts.\n")

    # Fetch all neighborhoods
    rows = psql_query(
        "SELECT id, name, owner_occupancy_pct, median_home_value "
        "FROM neighborhoods WHERE latitude IS NOT NULL ORDER BY id"
    )
    print(f"Rescoring {len(rows)} neighborhoods with 8-factor model...\n")

    scored = 0
    no_tract = 0
    no_parcels = 0
    updates = []

    for row in rows:
        nh_id = int(row[0])
        name = row[1]
        occ_pct = float(row[2]) if row[2] and row[2] != "" else None
        home_val = int(float(row[3])) if row[3] and row[3] != "" else None

        tract_fips = s2t.get(name)
        acs = tracts.get(tract_fips) if tract_fips else None
        parcel_count = parcel_counts.get(name, 0)

        if not acs:
            no_tract += 1
        if parcel_count == 0:
            no_parcels += 1

        rows_out = []

        # Parcel-level (verified)
        occ_s = score_owner_occ(occ_pct)
        rows_out.append({
            "key": "ownerOcc", "label": "Owner occupancy proxy", "value": occ_s, "max": 20, "icon": "home",
            "source": "parcel", "sourceLabel": "Parcel-level (verified)",
            "detail": f"{round(occ_pct)}% owner-occupied (mailing vs site address)" if occ_pct is not None else "No parcel data",
        })

        val_s = score_home_value(home_val)
        rows_out.append({
            "key": "homeValue", "label": "Home value fit", "value": val_s, "max": 15, "icon": "dollar",
            "source": "parcel", "sourceLabel": "Parcel-level (verified)",
            "detail": f"Median appraised: ${round(home_val / 1000)}K" if home_val else "No parcel data",
        })

        vol_s = score_door_volume(parcel_count)
        rows_out.append({
            "key": "doorVolume", "label": "Door volume per stop", "value": vol_s, "max": 10, "icon": "map",
            "source": "parcel", "sourceLabel": "Parcel-level (verified)",
            "detail": f"{parcel_count} parcels in subdivision" if parcel_count > 0 else "No parcel data",
        })

        # Tract-level (ACS)
        age_pct = acs["hvac_age"]["pct_1980_1999"] if acs else 0
        age_s = 20 if age_pct >= 60 else 15 if age_pct >= 40 else 10 if age_pct >= 20 else 5 if age_pct > 0 else 0
        rows_out.append({
            "key": "hvacAge", "label": "HVAC replacement age", "value": age_s, "max": 20, "icon": "clock",
            "source": "tract", "sourceLabel": "Tract-level estimate (ACS)",
            "detail": f"{age_pct}% of tract homes built 1980-1999" if acs else "No ACS data",
        })

        gas_pct = acs["gas"]["pct_gas"] if acs else 0
        gas_s = 10 if gas_pct >= 75 else 7 if gas_pct >= 50 else 4 if gas_pct >= 25 else 0
        rows_out.append({
            "key": "gas", "label": "Gas infrastructure", "value": gas_s, "max": 10, "icon": "flame",
            "source": "tract", "sourceLabel": "Tract-level estimate (ACS)",
            "detail": f"{gas_pct}% of tract homes use utility gas" if acs else "No ACS data",
        })

        inc_pct = acs["income"]["pct_50_100"] if acs else 0
        inc_s = 10 if inc_pct >= 35 else 8 if inc_pct >= 25 else 6 if inc_pct >= 15 else 3 if inc_pct > 0 else 0
        rows_out.append({
            "key": "hear", "label": "HEAR income eligibility", "value": inc_s, "max": 10, "icon": "users",
            "source": "tract", "sourceLabel": "Tract-level estimate (ACS)",
            "detail": f"{inc_pct}% of tract households in $50K-$100K band" if acs else "No ACS data",
        })

        ten_pct = acs["tenure"]["pct_15yr_plus"] if acs else 0
        ten_s = 10 if ten_pct >= 50 else 8 if ten_pct >= 40 else 5 if ten_pct >= 25 else 2 if ten_pct > 0 else 0
        rows_out.append({
            "key": "tenure", "label": "Long ownership tenure", "value": ten_s, "max": 10, "icon": "key",
            "source": "tract", "sourceLabel": "Tract-level estimate (ACS)",
            "detail": f"{ten_pct}% of owners moved in 15+ years ago" if acs else "No ACS data",
        })

        # Door-confirmed
        rows_out.append({
            "key": "condition", "label": "Roof/HVAC condition", "value": 0, "max": 5, "icon": "wrench",
            "source": "door", "sourceLabel": "Door-confirmed",
            "detail": "Not yet confirmed at door",
        })

        total = sum(r["value"] for r in rows_out)
        tier = score_tier(total)
        breakdown = json.dumps({"model": "parcel-tract-8factor", "totalScore": total, "tier": tier, "rows": rows_out})

        # Escape single quotes for SQL
        bd_escaped = breakdown.replace("'", "''")
        updates.append(
            f"UPDATE neighborhoods SET knock_score={total}, score_tier='{tier}', "
            f"score_breakdown='{bd_escaped}', updated_at=NOW() WHERE id={nh_id};"
        )

        scored += 1
        if scored <= 10 or scored % 20 == 0:
            parcel_pts = sum(r["value"] for r in rows_out if r["source"] == "parcel")
            tract_pts = sum(r["value"] for r in rows_out if r["source"] == "tract")
            print(f"  {nh_id} {name}: {total}/100 ({tier}) [parcel:{parcel_pts} tract:{tract_pts} door:0]")

    # Execute all updates in one transaction via stdin (avoid arg-length limits)
    print(f"\nExecuting {len(updates)} score updates...")
    sql = "BEGIN;\n" + "\n".join(updates) + "\nCOMMIT;"
    proc = subprocess.run(["psql"], input=sql, capture_output=True, text=True, env=DB_ENV)
    if proc.returncode != 0:
        print(f"SQL ERROR: {proc.stderr}")
        sys.exit(1)

    print(f"\nRescore complete. {scored} neighborhoods scored.")
    print(f"Missing tract data: {no_tract}, Missing parcel counts: {no_parcels}")

    # Summary
    summary_rows = psql_query(
        "SELECT zip || ' ' || score_tier || ' ' || count(*)::text "
        "FROM neighborhoods GROUP BY zip, score_tier ORDER BY zip, score_tier"
    )
    print("\nBy zip and tier:")
    for row in summary_rows:
        parts = row[0].split()
        print(f"  {parts[0]} {parts[1]}: {parts[2]}")

if __name__ == "__main__":
    main()
