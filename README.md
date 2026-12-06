# Champagne-atlas

Personlig vinatlas for Champagne: underregioner, landsbyer, lieux-dits og vinmarker over IGN-flyfoto, med kjeller- og smakslogg (kommer).

![Kartet på regionnivå](docs/bilder/kart-region.png)

## Status

| Del | Status |
| --- | --- |
| Kartdata: lieux-dits og vinmarker for hele Champagne | Ferdig, se `data/champagne.pmtiles` |
| Kartgrunnmur: flyfoto, underregioner, 119 landsbyer, zoomnivåer, søk | Ferdig, se `index.html` |
| Produsenter og flere kartlag (terreng, jordsmonn, vann, druer) | Ikke startet |
| Kjeller- og drikkelogg med bilder (Supabase) | Fungerer: innlogging, ny flaske, kjøpt/drukket, produsenter, bilder, visning i panel, kart og søk. Kjelleren fra Vinify er importert. |
| Etikettlesing med Claude | Ikke startet |

Funn og vurderinger står i `docs/`:
- [Steg 1: datasjekk](docs/rapport-steg1-datasjekk.md). INAOs parselldata mangler Champagne, matrikkelens lieux-dits fungerer, og IGN-flyfoto virker uten nøkkel.
- [Steg 2: lieux-dits og vinmarker](docs/rapport-steg2-lieux-dits-og-vinmarker.md). Steget dekker alle 635 kommunene, viser at BD TOPO er riktig kilde for vinmarker, og setter opp ukentlig INAO-sjekk.
- [Kartgrunnmuren](docs/rapport-kartgrunnmur.md). Gjelder appen: zoomnivåene, kartlagene, søket og landsbyene fra den gamle appen.

## Innhold

| Fil | Beskrivelse |
| --- | --- |
| `data/champagne.pmtiles` | Vektorfliser med lagene `communes` (z6–14), `vignes` (z9–15) og `lieux_dits` (z11–15) |
| `data/sok_lieux_dits.json` | Søkeindeks: `[navn, søkenavn, landsby, landsby_insee, har_vin, lon, lat]` per lieu-dit |
| `data/sammendrag.json` | Antall lieux-dits og vinmarkareal per landsby |
| `data/landsbyer.geojson` | De 119 landsbyene fra den gamle appen, med grense, underregion, cru og terroir |
| `data/regioner.geojson` | De 10 underregionene med druer, jordsmonn og stil |
| `data/kommuner.json` | Søkeindeks: `[navn, insee, lon, lat, vinmark_ha, landsby_id]` for alle 635 kommuner |
| `data/kilde/landsbyer.json` | Kilden til landsbyer og underregioner; rediger her og bygg på nytt |
| `data/champagne_communes.json` | INAOs 635 kommuner i appellasjonsområdet |
| `data/merged.json`, `data/chef_old_names.json` | Sammenslåtte kommuner, for eksempel Oger → Blancs-Coteaux |
| `index.html`, `src/` | Kart-appen: MapLibre, IGN-flyfoto, lagene over, panel og søk. Ingen byggesteg. |
| `vendor/` | MapLibre GL, pmtiles og supabase-js (se `vendor/README.md`) |
| `supabase/migrations/` | Databaseoppsettet: tabeller, tilgangsregler (RLS) og bildebøtte |
| `scripts/` | Skriptene som laget dataene, og `test_kart.js` (røyktest med skjermbilder) |

**Felter i `lieux_dits`:**
- `nom`: visningsnavn
- `commune`: dagens INSEE-kode
- `village` og `village_insee`: historisk landsby, også for sammenslåtte kommuner
- `ha`: areal
- `vigne_ha` og `vigne_pct`: vinmark ifølge BD TOPO
- `vigne`: 1 hvis lieu-dit har minst 0,25 ha eller minst 20 % vinmark

## Se kartet lokalt

PMTiles trenger en server som støtter byte-range-forespørsler:

```
npx http-server .
```

Åpne deretter http://localhost:8080. Pythons `http.server` støtter ikke byte-range. Flyfoto, Plan IGN og skrifter til kartetikettene hentes fra `data.geopf.fr`.

Røyktest i headless Chromium (trenger Playwright, ingen server):

```
node scripts/test_kart.js /tmp/skjermbilder
```

## Bygge dataene på nytt

Krever Python 3 med `shapely`, `pyproj` og `pyshp`, samt `tippecanoe` (2.17 eller nyere) og `tile-join`. Kjøringen tar rundt en halvtime, mest på grunn av nedlastingen per kommune.

```
pip install shapely pyproj pyshp
python3 -I scripts/fetch_communes.py work      # INAO-kommuneliste og kommunegrenser
python3 -I scripts/fetch_ld.py work            # lieux-dits per kommune fra cadastre.data.gouv.fr
scripts/fetch_bdtopo.sh work                   # BD TOPO-vinmarker fra IGNs WFS
python3 -I scripts/build.py work work/out      # GeoJSON-lag, historisk landsby, vinmarkandel
scripts/build_tiles.sh work/out                # PMTiles og søkeindeks
python3 -I scripts/build_landsbyer.py work      # landsbyer, underregioner og kommunesøk (skriver rett til data/)
cp work/out/champagne.pmtiles work/out/sok_lieux_dits.json work/out/sammendrag.json data/
```

Hjelpeskript:
- `scripts/wfs.py`: generell WFS-henter med sideinndeling.
- `scripts/compare.py`: sammenligner RPG og BD TOPO for testkommunene.
- `scripts/dbf.py`: leser INAO-shapefila.

## Kilder og lisens

Alle kartdata er åpne data under Licence Ouverte 2.0 (Etalab):

- Lieux-dits: [Etalab-matrikkelen](https://cadastre.data.gouv.fr/) (DGFiP)
- Vinmarker: [IGN BD TOPO](https://data.geopf.fr/wfs/ows), `zone_de_vegetation` med nature «Vigne»
- Kommuneliste: [INAO, Aires géographiques des AOC/AOP](https://www.data.gouv.fr/fr/datasets/53698ecca3a729239d203579/)
- Kommunegrenser: [geo.api.gouv.fr](https://geo.api.gouv.fr/)
- Bakgrunnskart: IGN Plan IGN v2 (WMTS `GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2`)
- Underregioner, cru og terroirtekster: egne notater fra den gamle appen «Champagne-kartet»
- Flyfoto: IGN BD ORTHO via Géoplateforme (WMTS `ORTHOIMAGERY.ORTHOPHOTOS`). Krediter «© IGN – BD ORTHO».

INAOs [parselldata for AOC-viner](https://www.data.gouv.fr/fr/datasets/5aaf6b7ec751df67b0d7a87f/) omfatter ikke Champagne per 30.11.2026. En ukentlig planlagt oppgave sjekker om det endrer seg.

## Merk

Repoet er offentlig. Kjellerlogg, smaksnotater, bilder og navn på personer skal ikke legges her. De hører hjemme i en database med innlogging, slik planen beskriver.
