#!/usr/bin/env python3
"""Retrieve two public county boundaries only; never retrieve parcel/owner bulk data."""
import pathlib, requests, json, datetime, hashlib
root = pathlib.Path(__file__).resolve().parents[2]
url = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer/1/query'
params = {'f':'geojson','where':"GEOID IN ('13121','13051')",'outFields':'GEOID,NAME','returnGeometry':'true','outSR':'4326'}
r = requests.get(url, params=params, timeout=60); r.raise_for_status(); data = r.json()
assert {f['properties']['GEOID'] for f in data['features']} == {'13121','13051'}
assert not data.get('exceededTransferLimit')
path = root/'artifacts/api-server/src/lib/parcel-county-boundaries.json'
path.write_text(json.dumps(data, separators=(',',':'))+'\n')
receipt = {'source':url,'params':params,'retrievedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'counties':{f['properties']['GEOID']:f['properties']['NAME'] for f in data['features']},'scope':'county boundaries only, no owner data'}
(root/'docs/pilot/PARCEL-COUNTY-BOUNDARIES.json').write_text(json.dumps(receipt,indent=2)+'\n')
print(json.dumps(receipt))
