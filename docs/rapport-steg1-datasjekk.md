# Champagne-atlas – steg 1: datasjekk (6. desember 2026)

**Hovedfunn:** INAO-datasettet har ingen data for Champagne. Matrikkelens lieux-dits finnes for alle fire testkommunene, og IGN-flyfoto fungerer i MapLibre uten nøkkel. Parsellaget bør derfor bygges på lieux-dits.

## 1. INAO, Délimitation parcellaire des AOC viticoles

- Fil: `2026-11-30-delim-parcellaire-aoc-shp.zip` (267 MB, publisert 30.11.2026), Lambert 93 (EPSG:2154).
- 11 765 polygoner, 357 appellasjoner. Hvert objekt er én appellasjon/denominasjon i én kommune (multipolygon), ikke én enkeltparsell.
- Felter: dt, type_prod, categorie, type_denom, signe, id_app, app, id_denom, denom, insee, cvi, nomcom, insee2011, nomcom2011, id_aire, crinao, grp_name1, grp_name2.
- Datasettbeskrivelsen sier selv at ikke alle AOC-er er digitalisert ennå.

## 2. Champagne, Coteaux Champenois og Rosé des Riceys

| Appellasjon | Polygoner | Kommuner |
| --- | --- | --- |
| Champagne | 0 | 0 |
| Coteaux Champenois | 0 | 0 |
| Rosé des Riceys | 0 | 0 |

Kryssjekk:
- Ingen treff i `app` eller `denom`. Treffene på «champ» er Burgund-lieux-dits og Saumur-Champigny.
- Ingen objekter i departementene Marne (51), Aube (10), Aisne (02), Haute-Marne (52) eller Seine-et-Marne (77).
- Ingen INAO-kontor (`dt`) for Champagne. De 14 kontorene i fila er Angers, Avignon, Bordeaux, Colmar, Corse, Dijon, Gaillac, La Valette du Var, Montpellier, Mâcon, Narbonne, Pau, Tours og Valence.

## 3. Etalab-matrikkelen: lieux-dits (cadastre.data.gouv.fr)

| Kommune | INSEE | Lieux-dits | Unike navn | Median / maks størrelse | Matrikkelparseller |
| --- | --- | --- | --- | --- | --- |
| Avize | 51029 | 75 | 70 | 5,0 / 120,9 ha | 4 536 |
| Cramant | 51196 | 93 | 89 | 4,2 / 33,9 ha | 4 830 |
| Verzenay | 51613 | 80 | 79 | 10,3 / 72,5 ha | 4 678 |
| Celles-sur-Ource | 10070 | 105 | 83 | 6,1 / 59,3 ha | 3 061 |

- Alle lieux-dits har navn, med feltene `nom`, `commune`, `created` og `updated`. Navnene står med store bokstaver og har ikke alltid aksenter («LE CHEMIN DE CHALONS»).
- Navn fra etiketter finnes: Les Robarts og Le Chemin de Chalons (Avize), Les Bionnes, Les Bourons og Le Gros Mont (Cramant).
- Lieux-dits dekker hele kommunen, også skog og bebyggelse. De sier ikke hvilke arealer som faktisk er vinmark.
- Størrelse: ca. 25–43 KB gzip per kommune. Hele Champagne (rundt 320 kommuner) blir trolig rundt 10 MB, som er greit for PMTiles.
- Merk at Cramant har INSEE-kode 51196, ikke 51200.

## 4. IGN-flyfoto i MapLibre

- WMTS `https://data.geopf.fr/wmts`, lag `ORTHOIMAGERY.ORTHOPHOTOS`, style `normal`, JPEG, TileMatrixSet `PM_0_19` (zoom 0–19).
- Testsiden over Avize (MapLibre GL JS 5, zoom 15) lastet 20 av 20 fliser uten feil, og CORS fungerte for WebGL. Avizes lieux-dits ble lagt over som GeoJSON. Se `docs/bilder/steg1-avize-flyfoto.png`.
- Ingen API-nøkkel. Capabilities oppgir `Fees: none`, og bruksvilkårene står på https://cartes.gouv.fr/cgu. Krediter «© IGN – BD ORTHO» i kartet.

## Anbefaling for neste steg

1. **Bygg parsellaget på lieux-dits fra matrikkelen.** Hent `lieux_dits` for alle kommunene i appellasjonsområdet, med kommunelisten fra datasettet «Aire d'appellation Champagne». Lag én PMTiles-fil. Vis navnene i vanlig skrift, og behold originalnavnet for søk.
2. **Finn ut hvor vinmarkene er.** Lieux-dits viser bare navngitte områder, ikke hvor vinrankene står. Det bør sjekkes som eget punkt, blant annet med IGNs Registre Parcellaire Graphique (RPG, vekstkode for vin) eller BD TOPO-vegetasjon, med OSM `landuse=vineyard` som reserve. Lieux-dits kan så klippes mot vinmarkarealet. Dette er ikke testet ennå.
3. **Følg med på INAO-dataene.** Datasettet blir oppdatert jevnlig. Kjør filtersjekken (`insee` begynner med 51, 10 eller 02) på nytt ved hver ny utgave.
4. **Bruk IGN-flyfoto direkte som WMTS-kilde** (maks zoom 19), som i testsiden.

## Merknader om miljøet

- Standardmiljøet blokkerte de franske datatjenestene. Økten bruker nå et personlig miljø, «champagne-atlas», som åpner www.data.gouv.fr, static.data.gouv.fr, object.files.data.gouv.fr, cadastre.data.gouv.fr, data.geopf.fr og geo.api.gouv.fr.
- Ingenting er lagt i et git-repo. Repoet i økten (vinmonopolet-varsler) hører ikke til dette prosjektet.
