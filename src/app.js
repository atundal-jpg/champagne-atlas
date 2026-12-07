// Champagne-atlas: kartgrunnmuren. Kart, underregioner, landsbyer, søk og detaljpanel.
import {lagStil, punkter, ZOOM, REGIONFARGE, CRUFARGE, regionFarge, cruFarge} from './kart.js';
import {Sok, kobleSokefelt} from './sok.js';
import {esc, fiks, tall, norm} from './tekst.js';
import {Logg} from './logg.js';
import {Kjeller} from './kjeller.js';

const BASE = new URL('.', location.href).href;
const $ = s => document.querySelector(s);
const hent = p => fetch(BASE + p).then(r => { if (!r.ok) throw new Error(p); return r.json(); });

const CHAMPAGNE = [[3.25, 47.85], [5.0, 49.5]];
const CRU_REKKE = ['Grand Cru', 'Premier Cru', ''];

// ---------- Data ----------
const [regionerFc, landsbyerFc, kommuner] = await Promise.all(
  [hent('data/regioner.geojson'), hent('data/landsbyer.geojson'), hent('data/kommuner.json')]);
const REG = Object.fromEntries(regionerFc.features.map(f => [f.properties.id, f.properties]));
const LB = Object.fromEntries(landsbyerFc.features.map(f => [f.properties.id, f]));
const LB_INSEE = Object.fromEntries(landsbyerFc.features.map(f => [f.properties.insee, f.properties.id]));
const KOM = Object.fromEntries(kommuner.map(r => [r[1], r]));        // [navn, insee, lon, lat, vin_ha, landsby_id]
let ldIndeks = [], ldPerLandsby = {};                                 // [nom, nom_norm, village, village_insee, vigne, lon, lat]

// ---------- Kart ----------
const pmt = new pmtiles.Protocol();
maplibregl.addProtocol('pmtiles', pmt.tile);
const map = new maplibregl.Map({
  container: 'map', style: lagStil(BASE), bounds: CHAMPAGNE, hash: true,
  minZoom: 6, maxZoom: 18.5, maxBounds: [[1.5, 46.8], [6.8, 50.5]], attributionControl: {compact: true}
});
map.addControl(new maplibregl.NavigationControl({visualizePitch: true}), 'top-right');
map.addControl(new maplibregl.GeolocateControl({positionOptions: {enableHighAccuracy: true}}), 'top-right');
map.addControl(new maplibregl.ScaleControl({unit: 'metric'}), 'bottom-left');
window.map = map;

map.on('load', () => {
  map.getSource('landsbypunkt').setData(punkter(landsbyerFc));
  map.getSource('regionpunkt').setData(punkter(regionerFc));
  oppdaterBand();
});
map.on('zoomend', oppdaterBand);
map.on('idle', () => { window.kartKlart = true; });

function oppdaterBand() {
  const z = map.getZoom();
  $('#band').innerHTML = z < ZOOM.landsby ? '<b>Region</b> · zoom inn for landsbygrenser og cru'
    : z < ZOOM.naert ? '<b>Landsby</b> · zoom inn for lieux-dits' : '<b>Nært</b> · lieux-dits og vinmarker';
}

// ---------- Panel ----------
const view = $('#view'), panel = $('#panel');
let stabel = [];
let kjeller = null;   // settes nederst
function vis(fn, ...args) {
  stabel.push([fn, args]);
  tegn();
}
function tegn() {
  const [fn, args] = stabel[stabel.length - 1];
  view.innerHTML = (stabel.length > 1 ? '<button class="back" data-tilbake>‹ Tilbake</button>' : '') + fn(...args);
  panel.scrollTop = 0;
  if (panel.classList.contains('min')) panel.classList.remove('min');
  if (kjeller) kjeller.panelTegnet(fn, args);
}
function hjem() { stabel = []; velgUt(); vis(hjemVisning); }

const fakta = rows => `<div class="facts">${rows.filter(Boolean).map(([v, l]) => `<div><b>${v}</b><small>${l}</small></div>`).join('')}</div>`;
const badge = cru => cru === 'Grand Cru' ? '<span class="badge gc">Grand Cru</span>' : cru === 'Premier Cru' ? '<span class="badge pc">Premier Cru</span>' : '';
const fargeModus = () => document.forms.layers.farge.value;

function hjemVisning() {
  const regs = regionerFc.features.map(f => f.properties);
  const ant = cru => landsbyerFc.features.filter(f => f.properties.cru === cru).length;
  return `<p class="kick">Vinatlas</p><h2>Champagne</h2>
  <p class="lead">${landsbyerFc.features.length} landsbyer i ${regs.length} underregioner over IGN-flyfoto. Zoom inn for kommunegrenser, Grand Cru og Premier Cru, og videre til lieux-dits og vinmarker.</p>
  ${fakta([[ant('Grand Cru'), 'Grand Cru'], [ant('Premier Cru'), 'Premier Cru'], [kommuner.filter(r => r[4] > 0).length, 'kommuner med vinmark']])}
  ${fargeModus() === 'cru' ? cruLegende() : ''}
  <h3>Underregioner</h3>
  <ul class="list">${regs.map(r => `<li><button data-region="${r.id}"><span class="sw" style="background:${REGIONFARGE[r.id]}"></span>${esc(r.navn)}<small>${r.landsbyer} landsbyer</small></button></li>`).join('')}</ul>
  <div class="legend" style="margin-top:14px"><span><i style="border-color:${CRUFARGE['Grand Cru']}"></i>Grand Cru</span><span><i style="border-color:#dfe6ea"></i>Premier Cru</span><span><i style="border-color:#8be04e"></i>Vinmark</span><span><i style="border-color:#ffd24a"></i>Lieu-dit</span></div>
  <p class="credits">Flyfoto og kart: © IGN (BD ORTHO, Plan IGN). Lieux-dits: cadastre Etalab (DGFiP). Vinmarker: IGN BD TOPO. Kommuner: INAO og geo.api.gouv.fr. Åpne data under Licence Ouverte 2.0. Terroirtekstene er egne notater.</p>`;
}
function cruLegende() {
  return `<div class="legend">${CRU_REKKE.map(c => `<span><span class="sw" style="background:${CRUFARGE[c]}"></span>${c || 'Øvrige'}</span>`).join('')}</div>`;
}

function regionVisning(id) {
  const r = REG[id];
  const lb = landsbyerFc.features.map(f => f.properties).filter(p => p.region === id);
  const ha = lb.reduce((s, p) => s + p.vinmark_ha, 0);
  return `<p class="kick">Underregion</p><h2><span class="sw" style="display:inline-block;background:${REGIONFARGE[id]};margin-right:8px"></span>${esc(r.navn)}</h2>
  ${fakta([[lb.length, 'landsbyer'], [lb.filter(p => p.cru === 'Grand Cru').length, 'Grand Cru'], [lb.filter(p => p.cru === 'Premier Cru').length, 'Premier Cru'], [tall(Math.round(ha)), 'ha vinmark']])}
  <h3>Druer</h3><p>${esc(r.druer)}</p>
  <h3>Jordsmonn</h3><p>${esc(r.jordsmonn)}</p>
  <h3>Stil</h3><p>${esc(r.stil)}</p>
  ${CRU_REKKE.map(c => {
    const l = lb.filter(p => p.cru === c).sort((a, b) => a.navn.localeCompare(b.navn, 'fr'));
    return l.length ? `<h3>${c || 'Øvrige landsbyer'}</h3><ul class="list">${l.map(p =>
      `<li><button data-landsby="${p.id}">${esc(p.navn)}<small>${tall(p.vinmark_ha)} ha</small></button></li>`).join('')}</ul>` : '';
  }).join('')}`;
}

function ldListe(insee) {
  // Samme navn kan ha flere polygoner i matrikkelen; vis navnet én gang
  const sett = new Set(), l = (ldPerLandsby[insee] || []).filter(r => r[4] && !sett.has(r[0]) && sett.add(r[0]));
  if (!ldIndeks.length) return '<p class="muted">Laster lieux-dits …</p>';
  if (!l.length) return '<p class="muted">Ingen lieux-dits med vinmark.</p>';
  return `<div class="chips">${l.map(r => `<button data-ld="${r[7]}">${esc(r[0])}</button>`).join('')}</div>`;
}

function landsbyVisning(id) {
  const p = LB[id].properties, r = REG[p.region];
  const del = norm2(p.kommune) !== norm2(p.navn) ? `<p class="muted">Del av kommunen ${esc(p.kommune)}.</p>` : '';
  return `<p class="kick"><button class="back" style="margin:0;font-size:12px;text-transform:uppercase;letter-spacing:.05em" data-region="${p.region}">${esc(r.navn)}</button></p>
  <h2>${esc(p.navn)} ${badge(p.cru)}</h2>${del}
  ${fakta([[tall(p.vinmark_ha), 'ha vinmark'], [p.med_vin, 'lieux-dits med vin'], p.eksposisjon && [esc(p.eksposisjon), 'eksposisjon']])}
  ${p.notat ? `<p>${esc(p.notat)}</p>` : ''}
  ${logg.landsbyHtml(p.insee)}
  <h3>Lieux-dits med vinmark</h3>${ldListe(p.insee)}`;
}
const norm2 = s => fiks(s).toLowerCase().replace(/[^a-zà-ÿœ]/g, '');

function kommuneVisning(insee) {
  const k = KOM[insee];
  if (!k) return `<p class="kick">Kommune</p><h2>Utenfor appellasjonen</h2><p class="muted">Kommunen er ikke i INAOs liste for Champagne.</p>`;
  return `<p class="kick">Kommune i appellasjonsområdet</p><h2>${esc(k[0])}</h2>
  ${fakta([[tall(k[4]), 'ha vinmark'], [new Set((ldPerLandsby[insee] || []).filter(r => r[4]).map(r => r[0])).size || '–', 'navn på lieux-dits med vin']])}
  <p class="muted">Ikke blant de ${landsbyerFc.features.length} landsbyene med underregion og terroirnotater ennå.</p>
  <h3>Lieux-dits med vinmark</h3>${ldListe(insee)}
  ${logg.landsbyHtml(insee)}`;
}

function ldVisning(d) {
  const lid = LB_INSEE[d.village_insee];
  return `<p class="kick">Lieu-dit</p><h2>${esc(d.nom)}</h2>
  <p>${lid ? `<button class="back" style="margin:0" data-landsby="${lid}">${esc(LB[lid].properties.navn)} ›</button>` : `<button class="back" style="margin:0" data-kommune="${d.village_insee}">${esc(d.village)} ›</button>`}</p>
  ${d.ha != null ? fakta([[tall(d.ha), 'ha'], [tall(d.vigne_ha), 'ha vinmark'], [`${d.vigne_pct} %`, 'vinmark']]) : ''}
  <p class="muted">Lieu-dit fra matrikkelen. Vinmarkandelen er beregnet fra IGN BD TOPO.</p>`;
}

// ---------- Valg og kartbevegelse ----------
const mobil = () => matchMedia('(max-width:760px)').matches;
const padding = () => mobil() ? {top: 60, left: 30, right: 30, bottom: Math.round(innerHeight * 0.46) + 20} : 50;
let valgtRegion = null;

function velgUt() {
  if (valgtRegion) map.setFeatureState({source: 'regioner', id: valgtRegion}, {valgt: false});
  valgtRegion = null;
  map.setFilter('landsby-valgt', ['==', ['get', 'id'], '']);
  map.setFilter('kommune-valgt', ['==', ['get', 'insee'], '']);
  map.setFilter('ld-valgt', ['==', ['get', 'nom'], '\u0000']);
}
function bbox(geom) {
  let b = [180, 90, -180, -90];
  const walk = c => typeof c[0] === 'number' ? (b = [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[0]), Math.max(b[3], c[1])]) : c.forEach(walk);
  walk(geom.coordinates);
  return [[b[0], b[1]], [b[2], b[3]]];
}

function velgRegion(id, fly = true) {
  velgUt();
  valgtRegion = id;
  map.setFeatureState({source: 'regioner', id}, {valgt: true});
  if (fly) { const b = REG[id].bbox; map.fitBounds([[b[0], b[1]], [b[2], b[3]]], {padding: padding(), maxZoom: 11}); }
  vis(regionVisning, id);
}
function velgLandsby(id, fly = true) {
  velgUt();
  map.setFilter('landsby-valgt', ['==', ['get', 'id'], id]);
  if (fly) map.fitBounds(bbox(LB[id].geometry), {padding: padding(), maxZoom: 13.5});
  vis(landsbyVisning, id);
}
function velgKommune(insee, fly = true) {
  velgUt();
  const lid = LB_INSEE[insee];
  if (lid) return velgLandsby(lid, fly);
  map.setFilter('kommune-valgt', ['==', ['get', 'insee'], insee]);
  const k = KOM[insee];
  if (fly && k) map.flyTo({center: [k[2], k[3]], zoom: 12.5, padding: padding()});
  vis(kommuneVisning, insee);
}
function velgLieuDit(d, fly = true) {
  velgUt();
  map.setFilter('ld-valgt', ['all', ['==', ['get', 'nom'], d.nom], ['==', ['get', 'village_insee'], d.village_insee]]);
  if (fly) {
    map.flyTo({center: [d.lon, d.lat], zoom: Math.max(map.getZoom(), 15.5), padding: padding()});
    // Hent areal fra kartfila når flisene er lastet
    map.once('idle', () => {
      const f = map.querySourceFeatures('ch', {sourceLayer: 'lieux_dits',
        filter: ['all', ['==', ['get', 'nom'], d.nom], ['==', ['get', 'village_insee'], d.village_insee]]})[0];
      const top = stabel[stabel.length - 1];
      if (f && top[0] === ldVisning && top[1][0] === d) { Object.assign(d, f.properties); tegn(); }
    });
  }
  vis(ldVisning, d);
}
const ldFraIndeks = r => ({nom: r[0], village: r[2], village_insee: r[3], lon: r[5], lat: r[6]});

view.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if ('tilbake' in b.dataset) { stabel.pop(); const [fn, args] = stabel[stabel.length - 1]; stabel.pop(); gjenta(fn, args); }
  else if (b.dataset.region) velgRegion(b.dataset.region);
  else if (b.dataset.landsby) velgLandsby(b.dataset.landsby);
  else if (b.dataset.kommune) velgKommune(b.dataset.kommune);
  else if (b.dataset.ld) velgLieuDit(ldFraIndeks(ldIndeks[+b.dataset.ld]));
  else logg.klikk(b);
});
function gjenta(fn, args) {
  if (fn === regionVisning) velgRegion(args[0]);
  else if (fn === landsbyVisning) velgLandsby(args[0]);
  else if (fn === kommuneVisning) velgKommune(args[0]);
  else if (fn === ldVisning) velgLieuDit(args[0]);
  else if (fn === hjemVisning) hjem();
  else vis(fn, ...args);
}
// Logoen går hjem: kjelleren når du er logget inn, ellers oversikten over Champagne
$('#home').addEventListener('click', e => {
  e.preventDefault();
  if (logg.bruker) { kjeller.vis(); return; }
  hjem(); map.fitBounds(CHAMPAGNE, {padding: padding()});
});

// Klikk i kartet: nærmeste nivå vinner
map.on('click', e => {
  const z = map.getZoom();
  const q = layers => map.queryRenderedFeatures(e.point, {layers: layers.filter(l => map.getLayer(l) && map.getLayoutProperty(l, 'visibility') !== 'none')})[0];
  let f;
  if (logg.kartKlikk(e)) return;
  if (z >= ZOOM.naert && (f = q(['ld-hit']))) return velgLieuDit({...f.properties, lon: e.lngLat.lng, lat: e.lngLat.lat}, false);
  if ((f = q(['landsby-fyll']))) return velgLandsby(f.properties.id, z < ZOOM.landsby);
  if (z >= 9 && (f = q(['kommune-hit']))) return velgKommune(f.properties.insee, false);
});
let hover = null;
map.on('mousemove', e => {
  const f = map.queryRenderedFeatures(e.point, {layers: ['landsby-fyll', 'ld-hit', 'kommune-hit', ...logg.kartLag()].filter(l => map.getLayer(l))})[0];
  map.getCanvas().style.cursor = f ? 'pointer' : '';
  const id = f && f.layer.id === 'landsby-fyll' ? f.properties.id : null;
  if (id !== hover) {
    if (hover) map.setFeatureState({source: 'landsbyer', id: hover}, {hover: false});
    if (id) map.setFeatureState({source: 'landsbyer', id}, {hover: true});
    hover = id;
  }
});

// ---------- Kartlag ----------
const form = document.forms.layers;
$('#layersBtn').addEventListener('click', () => {
  form.hidden = !form.hidden;
  $('#layersBtn').setAttribute('aria-expanded', !form.hidden);
});
const synlig = (ids, on) => ids.forEach(id => map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'));
function brukLag() {
  const f = form.elements;
  synlig(['ortho'], f.bg.value === 'ortho');
  synlig(['plan'], f.bg.value === 'plan');
  synlig(['demp'], f.bg.value === 'ortho');
  map.setPaintProperty('landsby-fyll', 'fill-color', f.farge.value === 'cru' ? cruFarge : regionFarge);
  synlig(['region-fyll'], f.farge.value === 'region');
  synlig(['vignes'], f.vignes.checked);
  synlig(['ld-linje', 'ld-hit', 'ld-navn'], f.ld.checked);
  f.ldAlle.disabled = !f.ld.checked;
  const ldf = f.ldAlle.checked ? null : ['==', ['get', 'vigne'], 1];
  ['ld-linje', 'ld-hit', 'ld-navn'].forEach(id => map.setFilter(id, ldf));
  synlig(['kommune-linje'], f.kommuner.checked);
  if (stabel.length && stabel[stabel.length - 1][0] === hjemVisning) tegn();
}
form.addEventListener('change', () => map.loaded() ? brukLag() : map.once('load', brukLag));

// Mobil: dra-håndtaket veksler mellom lite, middels og stort panel
$('#grip').addEventListener('click', () => {
  if (panel.classList.contains('min')) panel.classList.remove('min');
  else if (panel.classList.contains('max')) { panel.classList.remove('max'); panel.classList.add('min'); }
  else panel.classList.add('max');
});

// ---------- Søk ----------
const sok = new Sok();
sok.legg(regionerFc.features.map(f => ({type: 'region', navn: f.properties.navn, under: 'Underregion', data: f.properties.id})));
sok.legg(landsbyerFc.features.map(f => { const p = f.properties; return {type: 'landsby', navn: p.navn,
  under: [p.cru, REG[p.region].navn].filter(Boolean).join(' · '), data: p.id}; }));
// Kommunenavn også for landsbyer som heter noe annet enn kommunen (Blancs-Coteaux, Val de Livre …)
const lbNavn = new Set(landsbyerFc.features.map(f => f.properties.navn));
sok.legg(landsbyerFc.features.filter(f => !lbNavn.has(f.properties.kommune)).map(f => ({type: 'kommune', navn: f.properties.kommune,
  under: `Kommune · ${f.properties.navn}`, data: f.properties.insee})));
sok.legg(kommuner.filter(r => !r[5] && !lbNavn.has(r[0])).map(r => ({type: 'kommune', navn: r[0],
  under: r[4] ? `Kommune · ${tall(r[4])} ha vin` : 'Kommune · uten vinmark', data: r[1]})));
const vinSok = (p) => {
  kjeller.skjul();
  if (logg.velgFraSok(p)) return;
  if (p.type === 'region') velgRegion(p.data);
  else if (p.type === 'landsby') velgLandsby(p.data);
  else if (p.type === 'kommune') velgKommune(p.data);
  else velgLieuDit(ldFraIndeks(p.data));
};
kobleSokefelt($('#q'), $('#res'), sok, vinSok);

// Lieux-dits lastes etter kartet (4 MB, ca. 0,9 MB komprimert)
hent('data/sok_lieux_dits.json').then(d => {
  ldIndeks = d;
  d.forEach((r, i) => { r[7] = i; (ldPerLandsby[r[3]] ||= []).push(r); });
  for (const l of Object.values(ldPerLandsby)) l.sort((a, b) => a[0].localeCompare(b[0], 'fr'));
  sok.legg(d.map(r => ({type: r[4] ? 'ld' : 'ldx', navn: r[0], under: `${fiks(r[2])}${r[4] ? '' : ' · uten vinmark'}`, data: r})));
  const top = stabel[stabel.length - 1];
  if (top && (top[0] === landsbyVisning || top[0] === kommuneVisning)) tegn();
  else if (top && top[0] === logg.vinVisning) tegn();   // markeringen trenger navnene fra indeksen
  logg.tegnKart();
  window.sokKlart = true;
});

// ---------- Logg (Supabase) ----------
// Historisk INSEE -> [lon, lat] og navn, for produsenter og viner
const sted = insee => { const id = LB_INSEE[insee]; if (id) { const p = LB[id].properties; return [p.lon, p.lat]; }
  const k = KOM[insee]; return k ? [k[2], k[3]] : null; };
const landsbyNavn = insee => { if (!insee) return ''; const id = LB_INSEE[insee]; return id ? LB[id].properties.navn : KOM[insee] ? fiks(KOM[insee][0]) : ''; };
function finnLieuDit(insee, navn) {
  const n = norm(navn);
  const r = ldIndeks.find(x => (!insee || x[3] === insee) && norm(x[0]) === n) || ldIndeks.find(x => norm(x[0]) === n);
  if (r) velgLieuDit(ldFraIndeks(r)); else { $('#q').value = navn; $('#q').focus(); $('#q').dispatchEvent(new Event('input')); }
}
// Valg i skjemaene: de 119 landsbyene og alle andre kommuner med vinmark
const landsbyValg = () => {
  const ut = landsbyerFc.features.map(f => ({navn: f.properties.navn, insee: f.properties.insee}));
  const har = new Set(ut.map(x => x.insee));
  for (const r of kommuner) if (r[4] > 0 && !har.has(r[1])) ut.push({navn: fiks(r[0]), insee: r[1]});
  return ut.sort((a, b) => a.navn.localeCompare(b.navn, 'fr'));
};
// Lieux-dits fra loggen: navnet slik det står i kartfila (samme navn kan finnes flere ganger), plassering og markering
const ldRader = (insee, navn) => { const n = norm(navn); return ldIndeks.filter(x => x[3] === insee && norm(x[0]) === n); };
const ldNom = (insee, navn) => { const r = ldRader(insee, navn); return r.length ? [...new Set(r.map(x => x[0]))] : [navn]; };
const ldSted = (insee, navn) => { const r = ldRader(insee, navn)[0]; return r ? [r[5], r[6]] : null; };
const ldFilter = (insee, navner) => ['all', ['in', ['get', 'nom'], ['literal', navner.flatMap(n => ldNom(insee, n))]], ['==', ['get', 'village_insee'], insee]];
function markerLieuDit(ld) {
  velgUt();
  if (ld && ld.insee) map.setFilter('ld-valgt', ldFilter(ld.insee, ld.navner));
}
const lieuxDits = insee => [...new Set((ldPerLandsby[insee] || []).filter(r => r[4]).map(r => r[0]))];
// Bytt ut øverste visning (etter lagring) uten å legge en ny på stabelen
const erstatt = (fn, ...args) => { stabel.pop(); vis(fn, ...args); };
const tilbake = () => { if (stabel.length < 2) return; stabel.pop(); const [fn, args] = stabel[stabel.length - 1]; stabel.pop(); gjenta(fn, args); };
const logg = new Logg({map, vis, tegn, erstatt, tilbake, sok, sted, landsbyNavn, finnLieuDit, ldSted, ldNom, markerLieuDit, padding, velgKommune, landsbyValg, lieuxDits,
  toppVisning: () => stabel.length ? stabel[stabel.length - 1][0] : null});

// ---------- Kjelleren (hjemmesiden når du er logget inn) ----------
// Landsbyer utenfor de 119 med underregion, men der du har viner fra
const EKSTRA_REGION = {'10155': 'bar', '10264': 'bar', '51251': 'cdb'};
const regionAv = id => id && REG[id] ? {id, navn: REG[id].navn, farge: REGIONFARGE[id]} : null;
kjeller = new Kjeller(logg, {map, sted, landsbyNavn, ldSted,
  region: insee => insee ? regionAv(LB_INSEE[insee] ? LB[LB_INSEE[insee]].properties.region : EKSTRA_REGION[insee]) : null,
  regioner: regionerFc.features.map(f => regionAv(f.properties.id))});
logg.kjeller = kjeller;
// Med en lagret innlogging vises kjelleren med en gang, før loggen er hentet
try { if (localStorage.getItem('sb-okytaguxdopkxiezbpcm-auth-token')) kjeller.vis(); } catch {}

vis(hjemVisning);
