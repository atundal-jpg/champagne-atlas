"""Henter Etalab-matrikkelens lieux-dits per kommune. Bruk: python3 -I scripts/fetch_ld.py WORK_DIR
Gamle (sammenslåtte) koder gir 404; de dekkes av chef-lieu-kommunen."""
import json, os, sys, time, urllib.request, concurrent.futures as cf
root = sys.argv[1]
codes = [c['insee'] for c in json.load(open(f'{root}/aires/champagne_communes.json'))]
extra = f'{root}/aires/ekstra_chef_lieux.json'
if os.path.exists(extra):
    codes += json.load(open(extra))   # chef-lieux for sammenslåtte kommuner utenfor INAO-listen
os.makedirs(f'{root}/ld', exist_ok=True)
def get(c):
    out = f'{root}/ld/{c}.json.gz'
    if os.path.exists(out) and os.path.getsize(out) > 0: return c, 'have'
    url = f'https://cadastre.data.gouv.fr/bundler/cadastre-etalab/communes/{c}/geojson/lieux_dits'
    for i in range(40):
        try:
            data = urllib.request.urlopen(url, timeout=90).read()
            open(out + '.part', 'wb').write(data); os.replace(out + '.part', out); return c, 'ok'
        except urllib.error.HTTPError as e:
            if e.code == 404: return c, '404'
        except Exception:
            pass
        time.sleep(2)
    return c, 'fail'
res = {}
with cf.ThreadPoolExecutor(3) as ex:
    for n, (c, s) in enumerate(ex.map(get, codes)):
        res[c] = s
        if n % 25 == 0: print(n, c, s, flush=True)
json.dump(res, open(f'{root}/ld_status.json', 'w'))
from collections import Counter; print('DONE', Counter(res.values()))
