# Tredjepartsbiblioteker

Lagt inn i repoet slik at appen ikke er avhengig av en CDN. Oppdater ved å kopiere fra npm:

| Fil | Pakke | Versjon | Lisens |
| --- | --- | --- | --- |
| `maplibre-gl.js`, `maplibre-gl.css` | [maplibre-gl](https://github.com/maplibre/maplibre-gl-js) | 5.24.1 | BSD-3-Clause, se `LICENSE-maplibre-gl.txt` |
| `pmtiles.js` | [pmtiles](https://github.com/protomaps/PMTiles) | 4.5.0 | BSD-3-Clause |
| `supabase.js` (UMD) | [@supabase/supabase-js](https://github.com/supabase/supabase-js) | 2.120.0 | MIT, se `LICENSE-supabase-js.txt` |

```
npm pack maplibre-gl@5.24.1 pmtiles@4.5.0 @supabase/supabase-js@2.120.0   # pakk ut og kopier dist/-filene hit (supabase: dist/umd/supabase.js)
```
