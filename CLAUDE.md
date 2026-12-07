# Champagne-atlas – kontekst for Claude

Personlig vinatlas for Champagne. Brukeren skriver norsk; svar på norsk.
Planen ligger som Claude Doc: https://claude.ai/artifact/3G39dXt9aBZRbhodYg9Tx1 (les med Claude Docs-verktøyene, ikke web-fetch).

## Hva appen skal bli
- Kart (MapLibre GL JS) med IGN-flyfoto der lag tennes etter zoom: underregioner og landsbyer → kommunegrenser, Grand/Premier Cru, produsenter → lieux-dits og vinmarker.
- Kjeller- og drikkelogg: kjøpt, drukket hjemme/ute, pris, karakter, smaksnotater, hvem man delte med, bilder.
- Etikettbilder leses av Claude (Supabase edge function → Claude API), forslag godkjennes felt for felt.
- Data som skal flyttes inn: produsenter, viner, hendelser, bilder og 119 landsbyer fra den gamle Claude-appen («Champagne-kartet»), og en Vinify-eksport.
- Arkitektur: statisk webapp (Vercel/Netlify/Cloudflare Pages) + PMTiles som statiske filer + Supabase (Postgres, Storage, Auth).

## Status
- [x] Steg 1 datasjekk (`docs/rapport-steg1-datasjekk.md`)
- [x] Lieux-dits og vinmarker for hele Champagne → `data/champagne.pmtiles` (`docs/rapport-steg2-lieux-dits-og-vinmarker.md`)
- [x] Kartgrunnmur: MapLibre, flyfoto, landsbyer og underregioner fra den gamle appen, søk og zoom (`docs/rapport-kartgrunnmur.md`)
- [ ] Supabase: tabeller, RLS, bildebøtte, innlogging, import av den gamle loggen og skjemaer (ny flaske, kjøpt/drukket, produsent, bilder) er ferdig; Vinify-kjelleren er importert (27 viner, gammel_id `vinify-<id>`, årstallet i Vinify er degorgeringsår → `degorgert`, `aargang`='NV' unntatt Dom Pérignon); mangler: tidligere drukne champagner (venter på brukerens utvalg), bildeimport fra den gamle appen (2 bilder)
- [ ] Etikettlesing (edge function)
- [ ] Kartlag: terreng (RGE ALTI), jordsmonn (BRGM), vann, druer

## Datafakta (ikke oppdag disse på nytt)
- **INAOs «Délimitation parcellaire des AOC viticoles» har ikke Champagne** (verken Coteaux Champenois eller Rosé des Riceys), per utgaven 30.11.2026. Samme for IGN WFS-laget `AOC-VITICOLES:aire_parcellaire`. En ukentlig planlagt oppgave (søndag 19:13 norsk tid, «INAO-sjekk: Champagne i AOC-parselldata») varsler hvis det endrer seg.
- **Kommuneliste:** INAO «Aires géographiques des AOC/AOP», aire «Champagne» = 635 kommuner. Det er hele området der champagne kan lages; produksjonssonen for druene er 319 kommuner, men den listen finnes ikke som åpne data. BD TOPO finner vin i 322 landsbyer.
- **Vinmarker:** bruk IGN BD TOPO `BDTOPO_V3:zone_de_vegetation` med `nature='Vigne'` (33 196 ha i Champagne). RPG (`RPG.LATEST:parcelles_graphiques`, kode VRC) dekker bare 5–20 % og egner seg ikke. OpenStreetMap er ikke testet.
- **Sammenslåtte kommuner:** Oger og Vertus → Blancs-Coteaux (51612), Ay og Mareuil-sur-Ay → Aÿ-Champagne (51030), Louvois → Val-de-Livre (51564), Bisseuil → Aÿ-Champagne, m.fl. (19 totalt, se `data/merged.json`). Matrikkelen bruker dagens koder; bruk `village`/`village_insee` i `lieux_dits` for historisk landsby. Cramant er 51196 (ikke 51200), Avize 51029.
- **Tegnsett:** INAO-CSV-en er cp1252, ikke latin-1 (ellers blir «œ» kontrolltegn: Œuilly, Villers-aux-Nœuds). `champagne.pmtiles` har fortsatt feilen til neste bygg; `fiks()` i `src/tekst.js` retter visningen.
- **Lieux-dits:** Etalab-matrikkelen, `cadastre.data.gouv.fr/bundler/cadastre-etalab/communes/{insee}/geojson/lieux_dits`. Navn står i store bokstaver, ofte uten aksenter; `nom` i fila er et finere visningsnavn. Lieux-dits dekker hele kommunen, også skog og bebyggelse; bruk `vigne=1` for de med vin.
- **IGN-flyfoto:** WMTS `https://data.geopf.fr/wmts`, lag `ORTHOIMAGERY.ORTHOPHOTOS`, style `normal`, `TILEMATRIXSET=PM_0_19`, JPEG. Ingen nøkkel; krediter «© IGN – BD ORTHO». Vilkår: https://cartes.gouv.fr/cgu
- **WFS (data.geopf.fr/wfs/ows):** i CQL `BBOX(geom|geometrie, minLon, minLat, maxLon, maxLat, 'EPSG:4326')` er rekkefølgen lon/lat; i `BBOX=`-parameteren med `urn:ogc:def:crs:EPSG::4326` er den lat/lon. RPG bruker `geom`, BD TOPO `geometrie`.

## Appen
- Ingen byggesteg: `index.html` + ES-moduler i `src/` (`kart.js` stil/lag, `sok.js`, `tekst.js`, `app.js` panel/valg, `logg.js` Supabase-loggen, `skjema.js` skjemaer og bildeopplasting, `kjeller.js` kjelleren).
- **Kjelleren er hjemmesiden når man er logget inn** (valgt utkast «Reolen», uten kapasitetsnivåer eller ledige plasser): én flaske per vin (drukket eller i kjelleren) på reoler per underregion, sortert etter produsent; ark med alle gangene den er drukket og godkjente fakta; «Se vinmarken» flyr kartet til lieu-diten/landsbyen med en polaroid av siste bilde. Flaskebildet er siste bilde med `bilder.utsnitt`, ellers vinens egne, ellers samme cuvée i annen årgang, ellers en tegnet flaske. Landsbyer uten underregion i kartdataene får region fra `EKSTRA_REGION` i `app.js`. MapLibre og pmtiles ligger i `vendor/` (unpkg er blokkert i miljøet).
- Zoomnivåer: Region < 9,5, Landsby 9,5–13, Nært ≥ 13 (`ZOOM` i `src/kart.js`).
- Glyphs til kartetiketter: `https://data.geopf.fr/annexes/ressources/vectorTiles/fonts/{fontstack}/{range}.pbf` (Source Sans Pro Regular/Semibold/Bold/Italic). demotiles.maplibre.org er blokkert.
- Landsbyer og underregioner: rediger `data/kilde/landsbyer.json`, kjør `scripts/build_landsbyer.py work`. Bare 119 av ~322 vinlandsbyer har underregion ennå.
- Test: `node scripts/test_kart.js UTMAPPE` (Playwright, page.route med byte-range, skjermbilder).
- MapLibre: bare én zoom-`interpolate` per uttrykk, og den må ligge ytterst; `feature-state` må inn i hvert stopp.

## Supabase
- Eget prosjekt «Champagne-Atlas», ref `okytaguxdopkxiezbpcm`, eu-central-1 (Frankfurt). Ikke koblet til GitHub: migreringer legges inn med Supabase-MCP (`apply_migration`) **og** lagres som filer i `supabase/migrations/`.
- Tabeller: `produsenter`, `cuveer`, `viner`, `hendelser` (type `kjopt`/`drukket`), `bilder`, `fakta`.
- `bilder.utsnitt` = flaskens utsnitt i bildet `[x0,y0,x1,y1]` som andeler (alle 41 importerte bilder har det). `fakta` (tekst, kilde, url, `godkjent`) knyttes til produsent, cuvée eller vin; bare `godkjent` vises. Kilder: produsentens nettside og norske importører, aldri gjetting; brukeren godkjenner hver linje. Alle har `eier` (default `auth.uid()`) og RLS-policyen «egne rader». Kun `authenticated` har grants; `anon` har ingen.
- `hendelser.karakter` er poeng på 100-skala (50–100), ikke stjerner.
- `viner.kjeller` oppdateres av trigger på `hendelser` (kjøpt +antall, drukket med `kilde='kjeller'` −antall).
- `viner.lieu_dit`/`cuveer.lieu_dit` (flere skilles med «;») må være lieu-ditens navn nøyaktig som `nom` i kartfila (sammen med landsby_insee = `village_insee`); da fylles den i kartlaget `logg-ld` og markeres når vinen åpnes.
- Landsbyer lagres som historisk INSEE-kode (`landsby_insee`), samme nøkkel som `village_insee` i kartfila. Lieu-dit = `landsby_insee` + navn.
- Bilder: privat bøtte `bilder`, sti `<eier-uuid>/…` (håndheves av storage-policyer og check på `bilder.sti`).
- Prosjektinnstillinger: «Enable RLS on new tables automatically» på, «Grant API access automatically» av. Én bruker (eieren), opprettet i dashbordet; nye registreringer skal være slått av.
- Appen bruker den publiserbare nøkkelen (`src/logg.js`); den er offentlig med vilje. Service-nøkler skal aldri i repoet.
- `*.supabase.co` er blokkert i cloud-miljøet: test appen med falske svar (`falskSupabase` i `scripts/test_kart.js`), og bruk MCP for databasen.
- Vinify-eksporten (Cellar.xlsx) er en kjellerliste uten drikkehistorikk: `wineListManufacturerName`, `wineListWineName`, `vintageNo` (0 = NV), `quantity`, `purchasePriceWvat`, `subRegionName`, `Location`, `createdAt`. 27 champagnerader / 54 flasker. Fila skal ikke i repoet.
- Bilder krympes i nettleseren (2000 px, JPEG) før opplasting; visning via `createSignedUrls` (1 t). `crypto.randomUUID` finnes bare på https, derfor reserve i `skjema.js`.
- Den gamle appens logg leses med `mcp__claude-artifacts__db_list` (slug `83ab8ee2-fd1a-48cf-8415-8dcc29098051`, samlingene producers/wines/events/inbox). Dataene skal ikke i repoet.

## Bygging av kartdata
Se README («Bygge dataene på nytt»). Viktig:
- **Ikke** sett `"tippecanoe": {"minzoom": …}` på hvert objekt: tippecanoe 2.49 beholdt da bare ett objekt per flis. Bygg hvert lag for seg med `-Z/-z` og slå sammen med `tile-join` (`scripts/build_tiles.sh`).
- PMTiles krever en server som støtter byte-range: `npx http-server`. Pythons `http.server` støtter det ikke.
- Kartdata er åpne data under Licence Ouverte 2.0; krediter cadastre Etalab/DGFiP, IGN BD TOPO og BD ORTHO.

## Miljø og nettverk
- Cloud-miljøet «champagne-atlas» åpner www/static/object.files.data.gouv.fr, cadastre.data.gouv.fr, data.geopf.fr og geo.api.gouv.fr. Oppstartsskriptet installerer tippecanoe, gdal-bin og Python-pakkene.
- Proxyen bryter av og til forbindelser til data.gouv.fr og geo.api.gouv.fr («ws_closed_mid_exchange», ofte flere ganger på rad): prøv på nytt raskt med korte pauser, og hent maks 3 parallelt.
- Ikke åpnet: `cadastre.s3.rbx.io.cloud.ovh.net` (matrikkelens samlefiler per departement, som `latest/` omdirigerer til) og `overpass-api.de` (OSM).
- Headless Chromium-test: bruk `page.route` for lokale filer (proxyen avviser http til localhost med 405) og `--use-angle=swiftshader` for WebGL.

## Regler
- **Repoet er offentlig.** Kjellerlogg, smaksnotater, bilder, priser og navn på personer skal aldri hit; de hører hjemme i Supabase med innlogging og RLS. Ingen nøkler eller hemmeligheter i repoet.
- Spør brukeren før atlaset tar i bruk et eksisterende Supabase-prosjekt; vinvarsel-appen har sitt eget.
