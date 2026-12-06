"""Fetch WFS features in a lon/lat bbox with paging. usage: wfs.py TYPENAME minlon minlat maxlon maxlat OUT [CQL]"""
import sys, json, urllib.request, urllib.parse, time
t, x0, y0, x1, y1, out = sys.argv[1], *map(float, sys.argv[2:6]), sys.argv[6]
cql = sys.argv[7] if len(sys.argv) > 7 else None
feats, start = [], 0
while True:
    q = dict(SERVICE='WFS', VERSION='2.0.0', REQUEST='GetFeature', TYPENAMES=t, OUTPUTFORMAT='application/json',
             SRSNAME='EPSG:4326', COUNT='1000', STARTINDEX=str(start))
    if cql: q['CQL_FILTER'] = f"{cql} AND BBOX(geometrie,{x0},{y0},{x1},{y1},'EPSG:4326')" if 'BDTOPO' in t else f"{cql} AND BBOX(geom,{x0},{y0},{x1},{y1},'EPSG:4326')"
    else: q['BBOX'] = f'{y0},{x0},{y1},{x1},urn:ogc:def:crs:EPSG::4326'
    url = 'https://data.geopf.fr/wfs/ows?' + urllib.parse.urlencode(q)
    for i in range(8):
        try:
            d = json.load(urllib.request.urlopen(url, timeout=120)); break
        except Exception as e:
            err = e; time.sleep(5 * (i + 1))
    else:
        sys.exit(f'FAIL {err} {url}')
    fs = d.get('features', []); feats += fs
    if len(fs) < 1000: break
    start += 1000
json.dump({'type': 'FeatureCollection', 'features': feats}, open(out, 'w'))
print(t, len(feats))
