# Champagne-atlas – kartgrunnmuren (6. desember 2026)

**Hovedfunn:** `index.html` er nå selve kart-appen, ikke en testside. Kartet viser IGN-flyfoto med de 119 landsbyene og de ti underregionene fra den gamle appen. Lagene tennes etter zoom, og én søkelinje dekker underregioner, landsbyer, alle 635 kommuner og 46 372 lieux-dits. Appen har ingen byggesteg og kan legges rett på en statisk vertstjeneste.

![Regionnivå: underregionene fargelagt over flyfoto](bilder/kart-region.png)

## 1. Hva kartet viser

| Zoom | Navn i appen | Hva vises |
| --- | --- | --- |
| under 9,5 | Region | Underregionene og landsbyene, fargelagt etter underregion. Navn på underregionene, og Grand Cru-landsbyer fra zoom 8. |
| 9,5–13 | Landsby | Landsbygrenser med Grand Cru i gull og Premier Cru i sølv, kommunegrenser, alle landsbynavn og vinmarker (BD TOPO) |
| 13 og over | Nært | Lieux-dits med vinmark (gule linjer) og navn fra zoom 14, over flyfotoet |

Et merke øverst i kartet viser hvilket nivå du er på.

**Kartlag**, slått av og på fra knappen «Kartlag»:
- **Bakgrunn:** flyfoto (IGN BD ORTHO) eller kart (Plan IGN v2). Begge er åpne og krever ingen nøkkel.
- **Farge på landsbyene:** etter underregion, eller etter Grand Cru / Premier Cru / øvrige.
- **Lag:** vinmarker, lieux-dits (også de uten vinmark om du vil) og kommunegrenser.

**Panelet** (til høyre på PC, som et ark nederst på mobil):
- **Oversikt:** antall Grand Cru- og Premier Cru-landsbyer, og listen over underregioner.
- **Underregion:** druer, jordsmonn og stil fra den gamle appen, landsbyene gruppert etter cru, og vinmarkareal.
- **Landsby:** cru, eksposisjon, notat, hektar vinmark og alle lieux-dits med vinmark. Klikk på et navn for å fly dit.
- **Kommune utenfor de 119:** vinmarkareal og lieux-dits.
- **Lieu-dit:** areal, vinmark og andel, med lenke til landsbyen.

Klikk i kartet velger det nærmeste nivået: lieu-dit ved nær zoom, ellers landsby eller kommune. Kartets posisjon står i adressen (`#zoom/lat/lon`), så en lenke åpner samme utsnitt.

![Landsbynivå: Cramant med lieux-dits](bilder/kart-landsby-cramant.png)

## 2. Søk

Søket dekker underregioner, de 119 landsbyene, kommunenavn som avviker fra landsbynavnet (for eksempel Blancs-Coteaux og Val de Livre), de øvrige kommunene i appellasjonsområdet og alle lieux-dits.

- Aksenter, bindestreker og store og små bokstaver spiller ingen rolle.
- Ordene «Champagne», «Domaine» og «Maison» hoppes over når søket har flere ord.
- Små skrivefeil godtas hvis det er få vanlige treff: «cramnt» finner Cramant.
- Tastaturet virker: piltaster og Enter, og `/` hopper til søkefeltet.
- Lieux-dits lastes etter kartet (4 MB, rundt 0,9 MB komprimert), så kartet kommer raskt opp.

## 3. Data fra den gamle appen

`champagne.json` fra «Champagne-kartet» hadde underregioner, landsbyer, forenklede polygoner, elver og departementer. Med over i `data/kilde/landsbyer.json`:
- **10 underregioner:** druer, jordsmonn og stil.
- **119 landsbyer:** underregion, cru (17 Grand Cru, 42 Premier Cru), eksposisjon, notat og koordinater.

Fila har ingen personlige data, bare terroirtekster.

De grove polygonene fra den gamle appen er byttet ut med nøyaktige kommunegrenser fra geo.api.gouv.fr. `scripts/build_landsbyer.py` kobler hver landsby til sin INSEE-kode og bruker samme definisjon av historisk landsby som lieux-dits-laget:
- **Sammenslåtte landsbyer** (Oger, Mareuil-sur-Ay, Bisseuil, Louvois, Voipreux, Binson-et-Orquigny) får grensen til den gamle kommunen.
- **Hovedlandsbyen i en sammenslått kommune** (Vertus, Aÿ, Tauxières-Mutry, Reuil) får kommunen minus de sammenslåtte delene. Vertus blir altså Blancs-Coteaux uten Oger, Voipreux og Gionges.
- **Coligny** får hele Val-des-Marais, fordi INAO bare har den sammenslåtte kommunen.

Underregionene er landsbygrensene slått sammen.

| Fil | Innhold | Størrelse |
| --- | --- | --- |
| `data/landsbyer.geojson` | 119 landsbyer med grense, underregion, cru, terroir, vinmarkareal og antall lieux-dits | 272 kB |
| `data/regioner.geojson` | 10 underregioner med druer, jordsmonn, stil og etikettpunkt | 52 kB |
| `data/kommuner.json` | Søkeindeks for de 635 kommunene: navn, INSEE, punkt, vinmarkareal, landsby | 32 kB |

## 4. Rettet feil i eksisterende data

INAO-fila ble lest som latin-1, og da ble «œ» til et kontrolltegn i fire kommunenavn: Œuilly, Villers-aux-Nœuds, Mœurs-Verdey og Togny-aux-Bœufs. `champagne_communes.json`, `sammendrag.json` og `sok_lieux_dits.json` er rettet, og `fetch_communes.py` leser nå fila som cp1252. Navnene i `champagne.pmtiles` har fortsatt feilen, men appen retter dem når de vises. Fila blir riktig neste gang den bygges.

## 5. Teknisk

- **Ingen byggesteg:** `index.html`, ES-moduler i `src/` og MapLibre GL 5.24.1 og pmtiles 4.5.0 i `vendor/`. Ingen CDN er nødvendig, men skriftene til panelet (Fraunces og Manrope) hentes fra Google Fonts og faller tilbake til systemskrift.
- **Kartetiketter:** skriftene hentes fra IGN (`data.geopf.fr/annexes/ressources/vectorTiles/fonts`), samme vert som flyfotoet.
- **Filer:**
  - `src/kart.js`: kartstil og lag
  - `src/sok.js`: søk
  - `src/tekst.js`: normalisering og avstand for skrivefeil
  - `src/app.js`: panel, valg og kartlag
- **Test:** `node scripts/test_kart.js UTMAPPE` åpner appen i headless Chromium på PC- og mobilstørrelse, søker, klikker og tar skjermbilder. Lokale filer serveres via `page.route` med byte-range, så det trengs ingen webserver. Siste kjøring: ingen feil i konsollen.
- **Kjøre lokalt:** `npx http-server .` som før.

![Mobil: Verzenay](bilder/kart-mobil-verzenay.png)

## 6. Ikke gjort ennå

- **De øvrige vinlandsbyene:** rundt 200 kommuner med vinmark har ingen underregion. De vises med grense, vinmark og lieux-dits, men ikke farget. Det kan løses ved å legge dem inn i `data/kilde/landsbyer.json`, for eksempel med en underregion foreslått ut fra nabolandsbyene, og deretter kjøre byggeskriptet.
- **Elver:** den gamle appen hadde Marne, Aube og Seine som grove linjer. De er ikke tatt med, fordi vann er et eget kartlag i steg 6 (BD TOPO-hydrografi).
- **Hosting:** ikke satt opp. Den store kartfila (43 MB) krever en vert som støtter byte-range. Det må sjekkes for den verten vi velger. Cloudflare Pages har så vidt jeg vet en grense på 25 MB per fil, så der må `champagne.pmtiles` i så fall deles opp eller legges i R2.
- **Produsenter, egne flasker og «landsbyer du har drukket fra»:** kommer med Supabase i neste steg. Panelet for landsbyer har plass til dem.

## Neste steg

Steg 4 i planen: Supabase-tabeller, innlogging, import av data fra den gamle appen og Vinify. Det trengs en avklaring først: CLAUDE.md sier at du må spørres før atlaset bruker et eksisterende Supabase-prosjekt.
