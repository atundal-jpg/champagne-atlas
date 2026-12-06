"""Henter kommunelisten for AOC Champagne og kommunegrensene som build.py trenger.

Bruk: python3 -I scripts/fetch_communes.py WORK_DIR

Lager i WORK_DIR:
  aires/champagne_communes.json   INAO-kommuner i aire géographique «Champagne» (635)
  com/dep_XX.json                 dagens kommunegrenser per departement (geo.api.gouv.fr)
  com/merged.json                 INAO-koder som er slått sammen -> [(navn, type, chefLieu)]
  com/del_XXXXX.json              grensen til hver sammenslåtte (déléguée) kommune
  com/chef_old_names.json         historisk navn på chef-lieu (f.eks. 51612 -> Vertus)
"""
import csv, io, json, os, sys, time, urllib.request

W = sys.argv[1] if len(sys.argv) > 1 else 'work'
INAO_CSV = ('https://static.data.gouv.fr/resources/aires-geographiques-des-aoc-aop/'
            '20251009-122320/2025-10-09-comagri-communes-aires-ao.csv')
DEPS = ['51', '10', '02', '77', '52']


def get(url, tries=15):
    for i in range(tries):
        try:
            return urllib.request.urlopen(url, timeout=120).read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
        except Exception:
            pass
        time.sleep(2 + i)
    sys.exit(f'FAIL {url}')


os.makedirs(f'{W}/aires', exist_ok=True)
os.makedirs(f'{W}/com', exist_ok=True)

rows = list(csv.DictReader(io.StringIO(get(INAO_CSV).decode('cp1252')  # cp1252: latin-1 gjør œ til kontrolltegn), delimiter=';'))
ch = [r for r in rows if r['Aire géographique'] == 'Champagne']
communes = [{'insee': r['CI'], 'dep': r['Département'],
             'nom': ((r['Art'].strip('()') + ' ') if r['Art'] else '') + r['Commune']} for r in ch]
json.dump(communes, open(f'{W}/aires/champagne_communes.json', 'w'), ensure_ascii=False)
print('INAO-kommuner:', len(communes))

current = set()
for d in DEPS:
    data = get(f'https://geo.api.gouv.fr/departements/{d}/communes?format=geojson&geometry=contour&fields=code,nom')
    open(f'{W}/com/dep_{d}.json', 'wb').write(data)
    current |= {f['properties']['code'] for f in json.loads(data)['features']}

merged = {}
for c in sorted({x['insee'] for x in communes} - current):
    r = json.loads(get(f'https://geo.api.gouv.fr/communes_associees_deleguees?code={c}') or b'[]')
    merged[c] = [(x['nom'], x['type'], x['chefLieu']) for x in r]
    g = get(f'https://geo.api.gouv.fr/communes_associees_deleguees/{c}?format=geojson&geometry=contour')
    if g:
        open(f'{W}/com/del_{c}.json', 'wb').write(g)
json.dump(merged, open(f'{W}/com/merged.json', 'w'), ensure_ascii=False)
print('sammenslåtte:', len(merged))

chef_old = {}
for c in sorted({v[0][2] for v in merged.values() if v}):
    r = json.loads(get(f'https://geo.api.gouv.fr/communes_associees_deleguees?code={c}') or b'[]')
    chef_old[c] = [x['nom'] for x in r if x['code'] == c]
json.dump(chef_old, open(f'{W}/com/chef_old_names.json', 'w'), ensure_ascii=False)

# fetch_ld.py henter lieux-dits for dagens koder; chef-lieux utenfor INAO-listen må med (f.eks. 52140)
extra = sorted({v[0][2] for v in merged.values() if v} - {x['insee'] for x in communes})
json.dump(extra, open(f'{W}/aires/ekstra_chef_lieux.json', 'w'))
print('ekstra chef-lieux:', extra)
