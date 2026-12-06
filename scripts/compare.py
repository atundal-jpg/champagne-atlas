import json, sys
from shapely.geometry import shape
from shapely.ops import unary_union, transform
from pyproj import Transformer
d = sys.argv[1]
T = Transformer.from_crs(4326, 2154, always_xy=True).transform
def U(path, clip):
    gs = [transform(T, shape(f['geometry'])).buffer(0) for f in json.load(open(path))['features']]
    return unary_union(gs).intersection(clip) if gs else None
names = {'51029':'Avize','51196':'Cramant','51613':'Verzenay','10070':'Celles-sur-Ource'}
print('| Kommune | RPG (ha) | BD TOPO (ha) | Begge (ha) | Kun RPG | Kun BD TOPO | Union (ha) |')
for c, n in names.items():
    com = transform(T, shape(json.load(open(f'{d}/com_{c}.json'))['geometry']))
    r, b = U(f'{d}/rpg_{c}.json', com), U(f'{d}/bdt_{c}.json', com)
    ha = lambda g: g.area / 1e4
    print(f'| {n} | {ha(r):.0f} | {ha(b):.0f} | {ha(r.intersection(b)):.0f} | {ha(r.difference(b)):.0f} | {ha(b.difference(r)):.0f} | {ha(r.union(b)):.0f} |')
