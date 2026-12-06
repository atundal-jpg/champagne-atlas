"""Bygg landsby- og underregionlagene til kartgrunnmuren.

Bruk: python3 -I scripts/build_landsbyer.py WORK_DIR

Leser data/kilde/landsbyer.json (119 landsbyer og 10 underregioner fra den gamle appen),
data/champagne_communes.json, data/merged.json, data/chef_old_names.json og data/sammendrag.json.
Henter kommunegrenser fra geo.api.gouv.fr til WORK_DIR/com/ (gjenbruker filene fra
fetch_communes.py hvis de finnes).

Lager:
  data/landsbyer.geojson   landsbygrenser (historisk kommune) med underregion, cru og terroir
  data/regioner.geojson    underregioner (sammenslåtte landsbygrenser) med druer, jordsmonn og stil
  data/kommuner.json       søkeindeks for alle kommuner og historiske landsbyer:
                           [navn, insee, lon, lat, vinmark_ha, landsby_id]
"""
import json, os, sys, time, urllib.request
import numpy as np
from shapely.geometry import shape, mapping
from shapely.ops import unary_union
from shapely import transform as stransform
from pyproj import Transformer

W = sys.argv[1] if len(sys.argv) > 1 else 'work'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = lambda p: os.path.join(ROOT, 'data', p)
DEPS = ['51', '10', '02', '77', '52']
os.makedirs(f'{W}/com', exist_ok=True)

to93 = Transformer.from_crs(4326, 2154, always_xy=True)
to84 = Transformer.from_crs(2154, 4326, always_xy=True)
P93 = lambda g: stransform(g, lambda xy: np.column_stack(to93.transform(xy[:, 0], xy[:, 1])))
P84 = lambda g: stransform(g, lambda xy: np.round(np.column_stack(to84.transform(xy[:, 0], xy[:, 1])), 5))


def get(url, out, tries=40):
    """Hent til fil med nye forsøk; geo.api.gouv.fr bryter av og til forbindelsen."""
    if os.path.exists(out):
        return json.load(open(out))
    for i in range(tries):
        try:
            data = urllib.request.urlopen(url, timeout=120).read()
            open(out, 'wb').write(data)
            return json.loads(data)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
        except Exception:
            pass
        time.sleep(1 + min(i, 5))
    sys.exit(f'FAIL {url}')


src = json.load(open(D('kilde/landsbyer.json')))
inao = {c['insee']: c['nom'] for c in json.load(open(D('champagne_communes.json')))}
merged = json.load(open(D('merged.json')))                 # gammel kode -> [(navn, type, chefLieu)]
chef_old = {k: v[0] for k, v in json.load(open(D('chef_old_names.json'))).items() if v}
summary = json.load(open(D('sammendrag.json')))['villages']

cur = {}
for d in DEPS:
    j = get(f'https://geo.api.gouv.fr/departements/{d}/communes?format=geojson&geometry=contour&fields=code,nom',
            f'{W}/com/dep_{d}.json')
    for f in j['features']:
        cur[f['properties']['code']] = f
deleg = {}
for old in merged:
    j = get(f'https://geo.api.gouv.fr/communes_associees_deleguees/{old}?format=geojson&geometry=contour',
            f'{W}/com/del_{old}.json')
    if j:
        deleg[old] = shape(j['geometry'] if 'geometry' in j else j['features'][0]['geometry'])


def village(code):
    """Geometri (Lambert-93) og navn for en historisk landsby, slik build.py definerer den."""
    if code in deleg:
        return P93(deleg[code]).buffer(0), merged[code][0][0]
    g = P93(shape(cur[code]['geometry'])).buffer(0)
    for old, v in merged.items():          # chef-lieu: trekk fra de sammenslåtte landsbyene
        if v[0][2] == code and old in deleg:
            g = g.difference(P93(deleg[old]).buffer(0))
    name = chef_old.get(code) or inao.get(code) or cur[code]['properties']['nom']
    return g, name


def largest_ok(g, min_area=20000):
    """Fjern smale rester (< 2 ha) som differansen kan etterlate."""
    if g.geom_type == 'MultiPolygon':
        parts = [p for p in g.geoms if p.area >= min_area]
        return unary_union(parts) if parts else g
    return g


feats, geoms93 = [], {}
for v in src['landsbyer']:
    g, hist = village(v['insee'])
    g = largest_ok(g)
    geoms93[v['id']] = g
    s = summary.get(hist, {})
    feats.append({'type': 'Feature', 'geometry': mapping(P84(g.simplify(12))), 'properties': {
        'id': v['id'], 'navn': v['navn'], 'insee': v['insee'], 'kommune': cur.get(v['insee'], {}).get('properties', {}).get('nom') or cur[merged[v['insee']][0][2]]['properties']['nom'],
        'region': v['region'], 'cru': v['cru'], 'eksposisjon': v['eksposisjon'], 'notat': v['notat'],
        'lon': v['lon'], 'lat': v['lat'], 'ha': round(g.area / 1e4),
        'vinmark_ha': round(s.get('vigne_ha', 0)), 'lieux_dits': s.get('lieux_dits', 0), 'med_vin': s.get('med_vin', 0)}})
    if not s:
        print('mangler sammendrag for', v['navn'], hist)
json.dump({'type': 'FeatureCollection', 'features': feats}, open(D('landsbyer.geojson'), 'w'), ensure_ascii=False)
print('landsbyer:', len(feats))

# Underregioner: slå sammen landsbyene, lukk små hull mellom nabokommuner
reg_feats = []
for r in src['regioner']:
    parts = [geoms93[v['id']] for v in src['landsbyer'] if v['region'] == r['id']]
    u = unary_union([p.buffer(250) for p in parts]).buffer(-250)
    lab = u.representative_point() if u.geom_type == 'Polygon' else max(u.geoms, key=lambda p: p.area).representative_point()
    lab = P84(lab)
    minx, miny, maxx, maxy = P84(u.envelope).bounds
    reg_feats.append({'type': 'Feature', 'geometry': mapping(P84(u.simplify(40))), 'properties': {
        **r, 'landsbyer': len(parts), 'lon': lab.x, 'lat': lab.y, 'bbox': [minx, miny, maxx, maxy]}})
json.dump({'type': 'FeatureCollection', 'features': reg_feats}, open(D('regioner.geojson'), 'w'), ensure_ascii=False)
print('regioner:', len(reg_feats))

# Søkeindeks for alle kommuner i appellasjonsområdet og de historiske landsbyene
by_insee = {v['insee']: v['id'] for v in src['landsbyer']}
rows = []
codes = [c for c in inao if c in cur or c in deleg]
for c in sorted(set(codes) | {v[0][2] for v in merged.values()} & set(cur)):
    if c not in inao and c not in by_insee:
        continue
    g, hist = village(c)
    if g.is_empty:
        continue
    p = P84(largest_ok(g).representative_point())
    rows.append([hist, c, p.x, p.y, round(summary.get(hist, {}).get('vigne_ha', 0)), by_insee.get(c)])
json.dump(rows, open(D('kommuner.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print('kommuner i søket:', len(rows), 'med vin:', sum(1 for r in rows if r[4] > 0))
