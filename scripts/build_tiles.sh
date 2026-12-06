#!/bin/bash
# Bygger data/champagne.pmtiles fra GeoJSON-lagene som build.py lager.
# Hvert lag bygges for seg med eget zoomområde og slås sammen med tile-join.
# (En "tippecanoe"-nøkkel per objekt for minzoom fikk tippecanoe 2.49 til å kaste objekter.)
# Bruk: scripts/build_tiles.sh OUT_DIR   (krever tippecanoe >= 2.17)
set -e
O="${1:-work/out}"; TC="tippecanoe -q -f --no-tile-size-limit --detect-shared-borders"
$TC -o "$O/L_com.pmtiles" -l communes -Z6 -z14 "$O/communes.geojson"
$TC -o "$O/L_vig.pmtiles" -l vignes -Z9 -z15 "$O/vignes.geojson"
$TC -o "$O/L_ld.pmtiles" -l lieux_dits -Z11 -z15 -x nom_cadastre -x nom_norm -x commune_nom "$O/lieux_dits.geojson"
tile-join -q -f --no-tile-size-limit -o "$O/champagne.pmtiles" -n "Champagne lieux-dits og vinmarker" \
  -A "Lieux-dits: cadastre Etalab/DGFiP; vinmarker: IGN BD TOPO; kommuner: geo.api.gouv.fr (Licence Ouverte 2.0)" \
  "$O/L_com.pmtiles" "$O/L_vig.pmtiles" "$O/L_ld.pmtiles"
# Søkeindeks: ett punkt per lieu-dit
python3 -I - "$O" <<'PY'
import json, sys
from shapely.geometry import shape
o = sys.argv[1]; rows = []
for ft in json.load(open(f'{o}/lieux_dits.geojson'))['features']:
    p = ft['properties']; c = shape(ft['geometry']).representative_point()
    rows.append([p['nom'], p['nom_norm'], p['village'], p['village_insee'], p['vigne'], round(c.x, 5), round(c.y, 5)])
open(f'{o}/sok_lieux_dits.json', 'w').write('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False) for r in rows) + '\n]\n')
print('søkeindeks:', len(rows))
PY
