"""Bygg GeoJSON-lag for Champagne-atlaset: lieux-dits (med historisk landsby og vinmarkandel), vinmarker, kommuner.
usage: python3 -I build.py SCRATCH_DIR OUT_DIR
"""
import sys, os, json, gzip, glob, re, unicodedata
from collections import Counter
from shapely.geometry import shape, mapping
from shapely.ops import unary_union
from shapely import STRtree, transform as stransform
from pyproj import Transformer

S, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
to93 = Transformer.from_crs(4326, 2154, always_xy=True)
P93 = lambda g: stransform(g, lambda xy: __import__('numpy').column_stack(to93.transform(xy[:, 0], xy[:, 1])))

communes = json.load(open(f'{S}/aires/champagne_communes.json'))
inao = {c['insee']: c['nom'] for c in communes}
merged = json.load(open(f'{S}/com/merged.json'))           # gammel kode -> [(navn, type, chefLieu)]
chef_old = {k: v[0] for k, v in json.load(open(f'{S}/com/chef_old_names.json')).items() if v}

# Nåværende kommuner (geo.api) for de kodene som finnes, + chef-lieux for sammenslåtte
cur = {}
for d in ['51', '10', '02', '77', '52']:
    for f in json.load(open(f'{S}/com/dep_{d}.json'))['features']:
        cur[f['properties']['code']] = f
wanted_cur = {c for c in inao if c in cur} | {v[0][2] for v in merged.values()}

# Historiske landsbyer (communes déléguées) som er i INAO-listen
deleg = []
for old in merged:
    p = f'{S}/com/del_{old}.json'
    if not os.path.exists(p):
        print('mangler grense for', old); continue
    j = json.load(open(p))
    g = shape(j['geometry'] if 'geometry' in j else j['features'][0]['geometry'])
    deleg.append((old, merged[old][0][0], merged[old][0][2], P93(g).buffer(0)))
print('déléguées med grense:', len(deleg))

def pretty(n):
    """LES BASSES CORETTES -> Les Basses Corettes; behold småord."""
    small = {'de', 'du', 'des', 'la', 'le', 'les', 'aux', 'au', 'et', 'sur', 'sous', 'en', 'a', 'à'}
    words = re.split(r'(\s+|-|\')', n.lower())
    out = []
    for i, w in enumerate(words):
        if w and w not in small or i == 0:
            w = w[:1].upper() + w[1:]
        out.append(w)
    s = ''.join(out)
    s = re.sub(r"\b([LlDd])'(\w)", lambda m: m.group(1).upper() + "'" + m.group(2).upper(), s)
    return s[:1].upper() + s[1:]

def norm(n):
    return ''.join(c for c in unicodedata.normalize('NFD', n.lower()) if unicodedata.category(c) != 'Mn')

# Vinmarker (BD TOPO), klippet til Champagne-kommunene
area_geoms = [P93(shape(cur[c]['geometry'])).buffer(0) for c in wanted_cur if c in cur]
champ93 = unary_union(area_geoms)
vines_raw = json.load(open(f'{S}/vign/bdtopo_vigne_all.geojson'))['features']
vines = []
for f in vines_raw:
    g = P93(shape(f['geometry'])).buffer(0)
    if g.intersects(champ93):
        vines.append((f, g))
vtree = STRtree([g for _, g in vines])
print('vinmarkpolygoner i Champagne:', len(vines), 'areal ha:', round(sum(g.area for _, g in vines) / 1e4))

# Lieux-dits
ld_out, stats = [], Counter()
for c in sorted(wanted_cur):
    p = f'{S}/ld/{c}.json.gz'
    if not os.path.exists(p):
        stats['mangler_fil'] += 1; print('mangler lieux-dits for', c); continue
    for f in json.load(gzip.open(p))['features']:
        g4326 = shape(f['geometry'])
        g = P93(g4326).buffer(0)
        if g.is_empty: continue
        # historisk landsby
        vill_code, vill_name = c, inao.get(c) or cur.get(c, {}).get('properties', {}).get('nom', c)
        for old, name, chef, dg in deleg:
            if chef == c and g.representative_point().within(dg):
                vill_code, vill_name = old, inao.get(old, name); break
        if vill_code == c and c in chef_old:
            vill_name = chef_old[c]
        if vill_code not in inao:
            stats['utenfor_inao'] += 1; continue      # f.eks. resten av 52140 utenom Argentolles
        idx = vtree.query(g)
        vha = sum(g.intersection(vines[i][1]).area for i in idx) / 1e4 if len(idx) else 0.0
        ha = g.area / 1e4
        nom = f['properties'].get('nom') or ''
        ld_out.append({'type': 'Feature', 'geometry': mapping(g4326), 'properties': {
            'nom': pretty(nom), 'nom_cadastre': nom, 'nom_norm': norm(nom),
            'commune': c, 'commune_nom': cur.get(c, {}).get('properties', {}).get('nom', ''),
            'village': vill_name, 'village_insee': vill_code,
            'ha': round(ha, 2), 'vigne_ha': round(vha, 2), 'vigne_pct': round(100 * vha / ha) if ha else 0,
            'vigne': 1 if vha >= 0.25 or (ha and vha / ha >= 0.2) else 0}})
        stats['vigne' if ld_out[-1]['properties']['vigne'] else 'ikke_vigne'] += 1
print('lieux-dits:', len(ld_out), dict(stats))
json.dump({'type': 'FeatureCollection', 'features': ld_out}, open(f'{OUT}/lieux_dits.geojson', 'w'))

json.dump({'type': 'FeatureCollection', 'features': [
    {'type': 'Feature', 'geometry': f['geometry'], 'properties': {'id': f['properties']['id']}} for f, _ in vines]},
    open(f'{OUT}/vignes.geojson', 'w'))

com_out = []
for c in sorted(wanted_cur):
    if c in cur:
        com_out.append({'type': 'Feature', 'geometry': cur[c]['geometry'],
                        'properties': {'insee': c, 'nom': cur[c]['properties']['nom'], 'inao': 1 if c in inao else 0}})
json.dump({'type': 'FeatureCollection', 'features': com_out}, open(f'{OUT}/communes.geojson', 'w'))

# Sammendrag per historisk landsby
per = Counter(); perv = Counter(); perha = Counter()
for f in ld_out:
    p = f['properties']; per[p['village']] += 1; perv[p['village']] += p['vigne']; perha[p['village']] += p['vigne_ha']
json.dump({'villages': {k: {'lieux_dits': per[k], 'med_vin': perv[k], 'vigne_ha': round(perha[k], 1)} for k in per},
           'total_lieux_dits': len(ld_out), 'total_vigne_ha_bdtopo': round(sum(g.area for _, g in vines) / 1e4)},
          open(f'{OUT}/sammendrag.json', 'w'), ensure_ascii=False, indent=1)
