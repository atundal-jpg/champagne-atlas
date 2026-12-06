// Kartstil: IGN-bakgrunn, underregioner, landsbyer, kommuner, vinmarker og lieux-dits.
// Lagene tennes etter zoom slik planen beskriver:
//   Region  (< 9.5): underregionene og landsbyene, fargelagt etter underregion
//   Landsby (9.5–13): grensene, Grand Cru / Premier Cru, vinmarker
//   Nært    (≥ 13):  lieux-dits med navn over flyfotoet

export const ZOOM = {landsby: 9.5, naert: 13};

export const REGIONFARGE = {
  mdr: '#7f9550', pm: '#aab875', st: '#7fa39b', vm: '#cc8d4e', cse: '#b39a72',
  cdb: '#dcc56d', pmo: '#c3ae84', sez: '#e6ab63', mtg: '#e8bf52', bar: '#9289b0'
};
export const CRUFARGE = {'Grand Cru': '#c9a227', 'Premier Cru': '#a9b4bb', '': '#6f7a72'};

const WMTS = (layer, fmt) => 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0' +
  `&LAYER=${layer}&STYLE=normal&FORMAT=${fmt}&TILEMATRIXSET=PM_0_19&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`;

const FONT = ['Source Sans Pro Semibold'];
const FONT_B = ['Source Sans Pro Bold'];
const FONT_I = ['Source Sans Pro Italic'];

const match = (prop, table, fallback) => ['match', ['get', prop], ...Object.entries(table).flat(), fallback];
export const regionFarge = match('region', REGIONFARGE, '#888');
export const cruFarge = match('cru', CRUFARGE, CRUFARGE['']);

// Landsbyfyll: sterk i regionvisning, svinner bort mot nært hold så flyfotoet blir synlig.
// Uthevet (hover) landsby får sterkere fyll; zoom-interpoleringen må ligge ytterst.
const hov = (a, b) => ['case', ['boolean', ['feature-state', 'hover'], false], b, a];
const fyllOpasitet = ['interpolate', ['linear'], ['zoom'],
  7, hov(0.62, 0.85), ZOOM.landsby, hov(0.5, 0.7), 11.5, hov(0.22, 0.4), ZOOM.naert, hov(0.06, 0.25), 14, hov(0, 0.12)];

export function lagStil(base) {
  return {
    version: 8,
    glyphs: 'https://data.geopf.fr/annexes/ressources/vectorTiles/fonts/{fontstack}/{range}.pbf',
    sources: {
      ortho: {type: 'raster', tiles: [WMTS('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg')], tileSize: 256, maxzoom: 19,
              attribution: '© IGN – BD ORTHO'},
      plan: {type: 'raster', tiles: [WMTS('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'image/png')], tileSize: 256, maxzoom: 19,
             attribution: '© IGN – Plan IGN'},
      ch: {type: 'vector', url: `pmtiles://${base}data/champagne.pmtiles`,
           attribution: 'Lieux-dits: cadastre Etalab (DGFiP) · Vinmarker: IGN BD TOPO'},
      regioner: {type: 'geojson', data: `${base}data/regioner.geojson`, promoteId: 'id'},
      landsbyer: {type: 'geojson', data: `${base}data/landsbyer.geojson`, promoteId: 'id',
                  attribution: 'Kommunegrenser: geo.api.gouv.fr'},
      landsbypunkt: {type: 'geojson', data: {type: 'FeatureCollection', features: []}},
      regionpunkt: {type: 'geojson', data: {type: 'FeatureCollection', features: []}}
    },
    layers: [
      {id: 'ortho', type: 'raster', source: 'ortho'},
      {id: 'plan', type: 'raster', source: 'plan', layout: {visibility: 'none'}},
      // Dempet flyfoto i regionvisning, så fargene på underregionene leses
      {id: 'demp', type: 'background', maxzoom: 12,
       paint: {'background-color': '#10160f', 'background-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0.45, 11, 0.15, 12, 0]}},

      // Underregioner som lyse omriss bak landsbyene
      {id: 'region-fyll', type: 'fill', source: 'regioner', maxzoom: ZOOM.landsby + 1,
       paint: {'fill-color': ['match', ['get', 'id'], ...Object.entries(REGIONFARGE).flat(), '#888'],
               'fill-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0.28, ZOOM.landsby + 1, 0]}},
      {id: 'region-linje', type: 'line', source: 'regioner', maxzoom: 12,
       paint: {'line-color': '#fff', 'line-opacity': 0.75,
               'line-width': ['case', ['boolean', ['feature-state', 'valgt'], false], 3, 1.2]}},

      // Landsbyene
      {id: 'landsby-fyll', type: 'fill', source: 'landsbyer',
       paint: {'fill-color': regionFarge,
               'fill-opacity': fyllOpasitet}},

      // Vinmarker (BD TOPO)
      {id: 'vignes', type: 'fill', source: 'ch', 'source-layer': 'vignes', minzoom: 10.5,
       paint: {'fill-color': '#8be04e', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 10.5, 0, 11.5, 0.3, 15, 0.22]}},

      // Kommunegrenser fra kartfila
      {id: 'kommune-linje', type: 'line', source: 'ch', 'source-layer': 'communes', minzoom: 9,
       paint: {'line-color': '#ffffff', 'line-opacity': ['interpolate', ['linear'], ['zoom'], 9, 0.35, 12, 0.8],
               'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.5, 14, 1.6], 'line-dasharray': [3, 2]}},
      {id: 'kommune-hit', type: 'fill', source: 'ch', 'source-layer': 'communes', minzoom: 9,
       paint: {'fill-color': '#000', 'fill-opacity': 0}},

      // Lieux-dits
      {id: 'ld-linje', type: 'line', source: 'ch', 'source-layer': 'lieux_dits', minzoom: 12.5,
       filter: ['==', ['get', 'vigne'], 1],
       paint: {'line-color': '#ffd24a', 'line-opacity': ['interpolate', ['linear'], ['zoom'], 12.5, 0, 13.2, 0.9],
               'line-width': ['interpolate', ['linear'], ['zoom'], 12.5, 0.4, 16, 1.8]}},
      {id: 'ld-hit', type: 'fill', source: 'ch', 'source-layer': 'lieux_dits', minzoom: ZOOM.naert,
       filter: ['==', ['get', 'vigne'], 1], paint: {'fill-color': '#ffd24a', 'fill-opacity':
         ['case', ['boolean', ['feature-state', 'hover'], false], 0.18, 0]}},
      {id: 'ld-valgt', type: 'line', source: 'ch', 'source-layer': 'lieux_dits',
       filter: ['==', ['get', 'nom'], '\u0000'], paint: {'line-color': '#ff4d6d', 'line-width': 3.5}},

      // Landsbygrenser: Grand Cru i gull, Premier Cru i sølv
      {id: 'landsby-linje', type: 'line', source: 'landsbyer',
       paint: {'line-color': ['case', ['==', ['get', 'cru'], 'Grand Cru'], CRUFARGE['Grand Cru'],
                              ['==', ['get', 'cru'], 'Premier Cru'], '#dfe6ea', '#ffffff'],
               'line-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0.7, 12, 0.95],
               'line-width': ['interpolate', ['linear'], ['zoom'], 7,
                              ['match', ['get', 'cru'], 'Grand Cru', 1.4, 'Premier Cru', 0.9, 0.5], 13,
                              ['match', ['get', 'cru'], 'Grand Cru', 3.2, 'Premier Cru', 2.4, 1.4]]}},
      {id: 'landsby-valgt', type: 'line', source: 'landsbyer', filter: ['==', ['get', 'id'], ''],
       paint: {'line-color': '#ff4d6d', 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2.5, 14, 4.5]}},
      {id: 'kommune-valgt', type: 'line', source: 'ch', 'source-layer': 'communes', filter: ['==', ['get', 'insee'], ''],
       paint: {'line-color': '#ff4d6d', 'line-width': 3}},

      // Etiketter
      {id: 'ld-navn', type: 'symbol', source: 'ch', 'source-layer': 'lieux_dits', minzoom: 14,
       filter: ['==', ['get', 'vigne'], 1],
       layout: {'text-field': ['get', 'nom'], 'text-font': FONT_I, 'text-size': ['interpolate', ['linear'], ['zoom'], 14, 11, 17, 14],
                'text-max-width': 8, 'text-padding': 4},
       paint: {'text-color': '#fff6d6', 'text-halo-color': 'rgba(0,0,0,.85)', 'text-halo-width': 1.3}},
      landsbyNavn('landsby-navn', 9, ['!=', ['get', 'cru'], 'Grand Cru']),
      landsbyNavn('landsby-navn-gc', 8, ['==', ['get', 'cru'], 'Grand Cru']),
      {id: 'region-navn', type: 'symbol', source: 'regionpunkt', maxzoom: ZOOM.landsby + 0.5,
       layout: {'text-field': ['get', 'navn'], 'text-font': FONT_B, 'text-transform': 'uppercase',
                'text-letter-spacing': 0.08, 'text-max-width': 7,
                'text-size': ['interpolate', ['linear'], ['zoom'], 6, 10, 9, 15]},
       paint: {'text-color': '#ffffff', 'text-halo-color': 'rgba(10,18,14,.85)', 'text-halo-width': 1.6,
               'text-opacity': ['interpolate', ['linear'], ['zoom'], ZOOM.landsby - 0.6, 1, ZOOM.landsby + 0.4, 0]}}
    ]
  };
}

function landsbyNavn(id, minzoom, filter) {
  return {id, type: 'symbol', source: 'landsbypunkt', minzoom, filter,
    layout: {'text-field': ['get', 'navn'], 'text-font': FONT,
             'text-size': ['interpolate', ['linear'], ['zoom'], 8, ['match', ['get', 'cru'], 'Grand Cru', 12.5, 11],
                           13, ['match', ['get', 'cru'], 'Grand Cru', 17, 'Premier Cru', 15.5, 14.5]],
             'symbol-sort-key': ['match', ['get', 'cru'], 'Grand Cru', 0, 'Premier Cru', 1, 2],
             'text-padding': 3},
    paint: {'text-color': ['match', ['get', 'cru'], 'Grand Cru', '#ffe9a6', '#ffffff'],
            'text-halo-color': 'rgba(10,18,14,.9)', 'text-halo-width': 1.5,
            'text-opacity': ['interpolate', ['linear'], ['zoom'], 14, 1, 15, 0.55]}};
}

// Punkter for etiketter, laget fra egenskapene i GeoJSON-filene.
export const punkter = fc => ({type: 'FeatureCollection', features: fc.features.map(f => ({
  type: 'Feature', properties: f.properties, geometry: {type: 'Point', coordinates: [f.properties.lon, f.properties.lat]}}))});
