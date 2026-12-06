#!/bin/bash
# Henter BD TOPO-vinmarker (nature='Vigne') for Champagne-området i ruter på 0,25°.
# Bruk: scripts/fetch_bdtopo.sh WORK_DIR
set -e
W="${1:-work}"; D="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$W/vign/tiles"
for x in $(seq 2.75 0.25 4.95); do for y in $(seq 47.75 0.25 49.55); do
  f="$W/vign/tiles/bdt_${x}_${y}.json"; [ -s "$f" ] && continue
  python3 -I "$D/wfs.py" BDTOPO_V3:zone_de_vegetation "$x" "$y" "$(python3 -c "print($x+0.25)")" "$(python3 -c "print($y+0.25)")" "$f" "nature='Vigne'"
done; done
python3 -I - "$W" <<'PY'
import json, glob, sys
w = sys.argv[1]; seen = {}
for f in glob.glob(f'{w}/vign/tiles/*.json'):
    for ft in json.load(open(f))['features']:
        seen[ft['properties']['cleabs']] = ft
json.dump({'type': 'FeatureCollection', 'features': [
    {'type': 'Feature', 'geometry': f['geometry'], 'properties': {'id': f['properties']['cleabs']}} for f in seen.values()]},
    open(f'{w}/vign/bdtopo_vigne_all.geojson', 'w'))
print('vinmarkpolygoner:', len(seen))
PY
