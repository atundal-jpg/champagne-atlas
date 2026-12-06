# Champagne-atlas – steg 2: lieux-dits, vinmarker og INAO-sjekk (6. desember 2026)

**Hovedfunn:** Én kartfil (`data/champagne.pmtiles`, 43 MB) dekker nå alle 635 kommunene i Champagne-appellasjonen. Den har 46 372 lieux-dits og 24 550 vinmarkpolygoner fra BD TOPO. Kildene bør brukes slik:

- **BD TOPO:** den riktige kilden for hvor vinmarkene er.
- **RPG:** dekker bare 5–20 % og egner seg ikke.
- **OpenStreetMap:** ikke testet ennå.

INAO-dataene sjekkes nå automatisk hver søndag kveld.

## 1. Lieux-dits for hele Champagne

| | Antall |
| --- | --- |
| Kommuner i INAOs liste over appellasjonsområdet (Champagne og Coteaux Champenois) | 635 |
| Nåværende kommuner hentet fra matrikkelen | 616 (+ Colombey-les-Deux-Églises for Argentolles) |
| Gamle kommuner som er slått sammen og merket med historisk landsby | 19 |
| Lieux-dits totalt | 46 372 |
| Lieux-dits med vinmark (≥ 0,25 ha eller ≥ 20 % av arealet) | 8 481 |
| Landsbyer med vinmark | 322 (den offisielle produksjonssonen har 319) |

- **Kommuneliste:** INAO, «Aires géographiques des AOC/AOP» (CSV, 9.10.2025). De 635 kommunene utgjør området der champagne kan lages. Selve produksjonssonen for druene er 319 kommuner, men den listen finnes ikke som åpne data. At BD TOPO finner vin i 322 landsbyer, tyder på at datasettet fanger produksjonssonen godt.
- **Sammenslåtte landsbyer:**
  - Fire kjente vinlandsbyer er slått sammen med nabokommuner: Oger og Vertus (nå Blancs-Coteaux), Ay og Mareuil-sur-Ay (Aÿ-Champagne), og Louvois (Val-de-Livre).
  - Hver lieu-dit har derfor både `commune` (dagens kommune) og `village`/`village_insee` (historisk landsby). Den historiske landsbyen er funnet ut fra grensene for de gamle kommunene i geo.api.gouv.fr.
- **Navn:** Matrikkelen skriver navnene med store bokstaver, og aksenter mangler ofte. Fila har derfor et finere visningsnavn i `nom`. Originalnavnet og en søkeversjon uten aksenter ligger i søkeindeksen.
- **Kontroll mot kjente navn:** Les Robarts og Le Chemin de Chalons (Avize), Les Bionnes og Les Bourons (Cramant), og 135 lieux-dits i Oger.

**Innhold i kartfila** (`data/champagne.pmtiles`, PMTiles v3, vektorfliser):

| Lag | Zoom | Felter |
| --- | --- | --- |
| `communes` | 6–14 | insee, nom, inao |
| `vignes` | 9–15 | id (BD TOPO cleabs) |
| `lieux_dits` | 11–15 | nom, commune, village, village_insee, ha, vigne_ha, vigne_pct, vigne |

Andre filer i `data/`:
- `sok_lieux_dits.json`: søkeindeks med navn, landsby, vinmark og koordinater, ett punkt per lieu-dit (0,9 MB komprimert).
- `sammendrag.json`: antall lieux-dits og vinmarkareal per landsby.
- Rådataene (`lieux_dits.geojson`, `vignes.geojson`) lages på nytt med skriptene og ligger ikke i repoet.

## 2. Hvor ligger vinmarkene?

Sammenligning for de fire testkommunene, i hektar vinmark innenfor kommunegrensen:

| Kommune | RPG | BD TOPO | Kun i BD TOPO | Kun i RPG |
| --- | --- | --- | --- | --- |
| Avize | 12 | 255 | 243 | 0 |
| Cramant | 15 | 340 | 326 | 1 |
| Verzenay | 15 | 410 | 395 | 1 |
| Celles-sur-Ource | 66 | 301 | 237 | 2 |

- **BD TOPO** (`BDTOPO_V3:zone_de_vegetation`, nature = «Vigne»):
  - Gir 33 196 ha vinmark for hele området. Det stemmer godt med det vanlig oppgitte tallet på rundt 34 000 ha champagnevinmark. Det tallet har jeg fra hukommelsen og ikke sjekket mot en kilde.
  - Mot flyfotoet følger flatene vinrankene og utelater skog og bebyggelse.
  - Det er tegnet ut fra flyfoto, så nyplantinger kan mangle.
- **RPG** (`RPG.LATEST:parcelles_graphiques`, kode VRC): dekker bare en liten del, trolig fordi de fleste champagnedyrkere ikke søker landbruksstøtte gjennom dette systemet. Det egner seg ikke som vinmarklag.
- **OpenStreetMap:** ikke testet. Overpass-tjenesten (overpass-api.de) er blokkert i miljøet. Jeg ba om å få den åpnet, men forespørselen ble ikke registrert, fordi den må godkjennes fra kortet i samtalen og ikke fra et varsel. Siden BD TOPO dekker behovet, er OpenStreetMap lite viktig her.

## 3. INAO-sjekk ved hver ny utgave

En planlagt oppgave, «INAO-sjekk: Champagne i AOC-parselldata», kjører hver søndag kl. 19:13 (norsk tid) i miljøet «champagne-atlas». Første kjøring er i kveld. Du får push-varsel. Oppgaven:
1. Ser om data.gouv.fr har en nyere fil enn 30.11.2026.
2. Spør IGNs WFS-lag `AOC-VITICOLES:aire_parcellaire` over Montagne de Reims, Côte des Blancs og Côte des Bar. Det går raskt og krever ingen nedlasting.
3. Laster bare ned den store zip-fila hvis det er noe nytt, og rapporterer i så fall antall polygoner og kommuner per appellasjon.

## Se kartet

`index.html` viser IGN-flyfoto, vinmarkene i grønt og lieux-dits med navn, og har søk. Lieux-dits uten vinmark kan slås av og på. PMTiles krever en webserver som støtter byte-range, for eksempel `npx http-server` i denne mappa. Pythons `http.server` støtter det ikke.

## Neste steg

- Rådataene (`lieux_dits.geojson`, `vignes.geojson`) ligger ikke i repoet; de lages på nytt med skriptene (se README).
- Koble lieux-dits til flaskeloggen: `village_insee` + `nom` er en stabil nøkkel, og søkeindeksen kan brukes til forslag fra etikettlesingen.
- Vurder å dele `lieux_dits`-laget opp i ett lag med vin og ett uten, slik at fila blir mindre for mobil.

## Kilder

- INAO, Délimitation parcellaire des AOC viticoles: https://www.data.gouv.fr/fr/datasets/5aaf6b7ec751df67b0d7a87f/
- INAO, Aires géographiques des AOC/AOP: https://www.data.gouv.fr/fr/datasets/53698ecca3a729239d203579/
- VITACEAE, Aire d'appellation Champagne (antall kommuner per sone): https://www.data.gouv.fr/datasets/6ade2d49c4d6e9e947d5155d
- Etalab-matrikkelen, lieux-dits: https://cadastre.data.gouv.fr/
- IGN Géoplateforme WFS (BD TOPO, RPG): https://data.geopf.fr/wfs/ows
- Kommunegrenser og sammenslåtte kommuner: https://geo.api.gouv.fr/
