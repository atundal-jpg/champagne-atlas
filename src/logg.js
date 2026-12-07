// Kjeller- og drikkelogg fra Supabase: innlogging, produsenter, viner og hendelser,
// og hvordan de vises i panelet, i søket og på kartet.
// Nøkkelen under er den publiserbare (offentlige) nøkkelen; dataene beskyttes av RLS i databasen.
import {esc, tall} from './tekst.js';
import {Skjema} from './skjema.js';

const SUPABASE_URL = 'https://okytaguxdopkxiezbpcm.supabase.co';
const SUPABASE_NOKKEL = 'sb_publishable_vvDEdOvdIqfaN6Q79qHoKg_lvv6zkp0';
const TABELLER = ['produsenter', 'cuveer', 'viner', 'hendelser', 'bilder', 'fakta'];
const LOGGTYPER = ['produsent', 'vin'];

const dato = s => { if (!s) return ''; const [y, m, d] = s.split('-'); return `${+d}.${+m}.${y}`; };
const poeng = n => n ? `<span class="poeng" title="${n} av 100 poeng">${n} p</span>` : '';
const kr = (p, v) => p == null ? '' : `${Number.isInteger(+p) ? tall(+p) : (+p).toLocaleString('nb-NO', {minimumFractionDigits: 2, maximumFractionDigits: 2})} ${v === 'NOK' || !v ? 'kr' : esc(v)}`;
export const vinTittel = v => [v.cuvee || v.produsent, v.aargang].filter(Boolean).join(' ');

export class Logg {
  // ui: {map, vis, tegn, toppVisning, velgLandsby, velgKommune, finnLieuDit, sted, landsbyNavn, sok}
  constructor(ui) {
    this.ui = ui;
    this.db = supabase.createClient(SUPABASE_URL, SUPABASE_NOKKEL, {auth: {persistSession: true, autoRefreshToken: true}});
    this.bruker = null;
    this.d = {produsenter: [], cuveer: [], viner: [], hendelser: [], bilder: [], fakta: []};
    this.klar = false;        // true når vi vet om du er logget inn og loggen er hentet
    this.kjeller = null;      // settes av app.js
    this.fraKjeller = null;   // vinen du gikk fra kjelleren til kartet med
    // Visningene sendes til ui.vis og må derfor være faste funksjoner
    this.kontoVisning = this.kontoVisning.bind(this);
    this.vinVisning = this.vinVisning.bind(this);
    this.produsentVisning = this.produsentVisning.bind(this);
    this.visninger = new Set([this.kontoVisning, this.vinVisning, this.produsentVisning]);
    this.skjema = new Skjema(this);

    this.knapp = document.getElementById('kontoBtn');
    this.knapp.addEventListener('click', () => { this.kjeller?.skjul(); this.ui.vis(this.kontoVisning); });
    document.getElementById('view').addEventListener('submit', e => this.send(e));
    this.db.auth.onAuthStateChange((_hendelse, okt) => {
      const b = okt ? okt.user : null;
      if ((b && b.id) === (this.bruker && this.bruker.id)) { if (!this.klar && !b) this.tom(); return; }
      const ny = !this.bruker && b, ut = this.bruker && !b;
      this.bruker = b;
      // Kjelleren er hjemmesiden når du er logget inn
      if (ny && this.kjeller && !this.kjeller.synlig() && !this.ui.toppVisning()?.name?.match(/Skjema/)) setTimeout(() => this.kjeller.vis(), 0);
      if (ut && this.kjeller) setTimeout(() => this.kjeller.skjul(), 0);
      // Supabase anbefaler å ikke vente på andre kall inne i denne tilbakekallingen
      setTimeout(() => (b ? this.last() : this.tom()), 0);
    });
  }

  // ---------- Data ----------
  async last() {
    const svar = await Promise.all(TABELLER.map(t => this.db.from(t).select('*')));
    const feil = svar.find(r => r.error);
    if (feil) { console.error(feil.error); this.melding = 'Kunne ikke hente loggen: ' + feil.error.message; }
    TABELLER.forEach((t, i) => { this.d[t] = svar[i].data || []; });
    this.klar = true;
    this.oppdater();
  }
  tom() {
    TABELLER.forEach(t => { this.d[t] = []; });
    this.klar = true;
    this.oppdater();
  }
  P(id) { return this.d.produsenter.find(p => p.id === id); }
  V(id) { return this.d.viner.find(v => v.id === id); }
  hendelserFor(vinId) {
    return this.d.hendelser.filter(h => h.vin_id === vinId).sort((a, b) => (b.dato || '').localeCompare(a.dato || ''));
  }
  // Landsbyen en vin hører til: vinens egen, ellers produsentens hjemlandsby
  vinLandsby(v) { return v.landsby_insee || (this.P(v.produsent_id) || {}).landsby_insee || null; }
  // Lieux-dits en vin kommer fra: vinens egne, ellers cuvéens. Flere skilles med «;». Gir {insee, navner} eller null.
  vinLieuDit(v) {
    const c = v.cuvee_id && this.d.cuveer.find(x => x.id === v.cuvee_id);
    const tekst = v.lieu_dit || (c && c.lieu_dit);
    const navner = (tekst || '').split(';').map(x => x.trim()).filter(Boolean);
    if (!navner.length) return null;
    return {navner, insee: v.lieu_dit ? this.vinLandsby(v) : (c.landsby_insee || this.vinLandsby(v))};
  }

  oppdater() {
    const i = this.d.viner.reduce((s, v) => s + v.kjeller, 0);
    this.knapp.textContent = this.bruker ? 'Liste' : 'Logg inn';
    this.knapp.title = this.bruker ? `Kjellerlisten${i ? `: ${i} flasker` : ''}` : '';
    this.tegnKart();
    this.oppdaterSok();
    if (this.kjeller) {
      this.kjeller.tegn();
      if (this.kjeller.åpen) { const y = this.kjeller.ark.scrollTop; this.kjeller.åpne(this.kjeller.åpen); this.kjeller.ark.scrollTop = y; }
    }
    const top = this.ui.toppVisning();
    // Skjemaer tegnes ikke på nytt, så det du har skrevet blir stående
    const skjema = [this.skjema.vinSkjema, this.skjema.hendelseSkjema, this.skjema.produsentSkjema].includes(top);
    if (top && !skjema && (this.visninger.has(top) || top.name === 'landsbyVisning' || top.name === 'kommuneVisning')) this.ui.tegn();
  }

  // ---------- Søk ----------
  oppdaterSok() {
    const s = this.ui.sok;
    s.fjern(p => LOGGTYPER.includes(p.type));
    s.legg(this.d.produsenter.map(p => ({type: 'produsent', navn: p.navn,
      under: ['Produsent', this.ui.landsbyNavn(p.landsby_insee)].filter(Boolean).join(' · '), data: p.id})));
    s.legg(this.d.viner.map(v => ({type: 'vin', navn: `${v.produsent} ${vinTittel(v)}`,
      under: v.kjeller ? `I kjelleren: ${v.kjeller}` : 'Egen vin', data: v.id})));
  }
  velgFraSok(p) {
    if (p.type === 'produsent') { this.flyTil(this.P(p.data)?.landsby_insee); this.ui.vis(this.produsentVisning, p.data); return true; }
    if (p.type === 'vin') { this.flyTilVin(this.V(p.data)); this.ui.vis(this.vinVisning, p.data); return true; }
    return false;
  }
  flyTilVin(v) {
    const ld = this.vinLieuDit(v);
    const pkt = ld ? ld.navner.map(n => this.ui.ldSted(ld.insee, n)).filter(Boolean) : [];
    if (pkt.length === 1) this.ui.map.flyTo({center: pkt[0], zoom: Math.max(this.ui.map.getZoom(), 14.5), padding: this.ui.padding()});
    else if (pkt.length) {
      const b = pkt.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [180, 90, -180, -90]);
      this.ui.map.fitBounds([[b[0] - 0.004, b[1] - 0.003], [b[2] + 0.004, b[3] + 0.003]], {padding: this.ui.padding(), maxZoom: 14.5});
    }
    else this.flyTil(this.vinLandsby(v));
  }
  flyTil(insee) {
    const s = insee && this.ui.sted(insee);
    if (s) this.ui.map.flyTo({center: s, zoom: Math.max(this.ui.map.getZoom(), 11.5), padding: this.ui.padding()});
  }

  // ---------- Kart: produsentnåler og landsbyer du har drukket fra ----------
  tegnKart() {
    const map = this.ui.map;
    if (!map.isStyleLoaded()) { map.once('idle', () => this.tegnKart()); return; }
    if (!map.getSource('logg-produsenter')) this.lagKartlag();
    // Flere produsenter i samme landsby legges i en liten ring rundt landsbypunktet
    const perLandsby = {};
    const nåler = [];
    for (const p of this.d.produsenter) {
      if (!p.vis_i_kartet || !p.landsby_insee) continue;
      const s = this.ui.sted(p.landsby_insee);
      if (!s) continue;
      const i = (perLandsby[p.landsby_insee] = (perLandsby[p.landsby_insee] || 0) + 1) - 1;
      const v = i * 2.4, r = i ? 0.0035 : 0;
      nåler.push({type: 'Feature', properties: {id: p.id, navn: p.navn},
        geometry: {type: 'Point', coordinates: [s[0] + r * Math.cos(v) * 1.5, s[1] + 0.0025 + r * Math.sin(v)]}});
    }
    map.getSource('logg-produsenter').setData({type: 'FeatureCollection', features: nåler});
    // Lieux-dits du har viner fra
    const ld = [...new Set(this.d.viner.map(v => this.vinLieuDit(v)).filter(x => x && x.insee)
      .flatMap(x => x.navner.flatMap(n => this.ui.ldNom(x.insee, n)).map(n => `${x.insee}|${n}`)))];
    const f = ['in', ['concat', ['get', 'village_insee'], '|', ['get', 'nom']], ['literal', ld]];
    ['logg-ld', 'logg-ld-linje'].forEach(id => map.setFilter(id, f));
    const drukket = {};
    for (const h of this.d.hendelser) {
      if (h.type !== 'drukket') continue;
      const insee = this.vinLandsby(this.V(h.vin_id) || {});
      if (insee) drukket[insee] = (drukket[insee] || 0) + h.antall;
    }
    map.getSource('logg-drukket').setData({type: 'FeatureCollection', features: Object.entries(drukket).map(([insee, n]) => {
      const s = this.ui.sted(insee);
      return s && {type: 'Feature', properties: {insee, antall: n}, geometry: {type: 'Point', coordinates: s}};
    }).filter(Boolean)});
  }
  lagKartlag() {
    const map = this.ui.map, tom = {type: 'FeatureCollection', features: []};
    map.addSource('logg-produsenter', {type: 'geojson', data: tom, promoteId: 'id'});
    map.addSource('logg-drukket', {type: 'geojson', data: tom});
    const ingen = ['in', ['get', 'nom'], ['literal', []]];
    map.addLayer({id: 'logg-ld', type: 'fill', source: 'ch', 'source-layer': 'lieux_dits', minzoom: 10.5, filter: ingen,
      paint: {'fill-color': '#ff4d6d', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 10.5, 0.45, 15, 0.22]}}, 'ld-valgt');
    map.addLayer({id: 'logg-ld-linje', type: 'line', source: 'ch', 'source-layer': 'lieux_dits', minzoom: 10.5, filter: ingen,
      paint: {'line-color': '#ffd0d9', 'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 0.8, 16, 2]}}, 'ld-valgt');
    map.addLayer({id: 'logg-drukket', type: 'circle', source: 'logg-drukket', maxzoom: 13,
      paint: {'circle-color': '#ff4d6d', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5,
              'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, ['min', 7, ['+', 3, ['get', 'antall']]], 12, ['min', 11, ['+', 5, ['get', 'antall']]]],
              'circle-translate': [0, -10], 'circle-opacity': 0.95}});
    map.addLayer({id: 'logg-produsent', type: 'circle', source: 'logg-produsenter', minzoom: 9,
      paint: {'circle-color': '#1d3b2f', 'circle-stroke-color': '#f3c9d1', 'circle-stroke-width': 2,
              'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 4, 14, 8]}});
    map.addLayer({id: 'logg-produsent-navn', type: 'symbol', source: 'logg-produsenter', minzoom: 10.5,
      layout: {'text-field': ['get', 'navn'], 'text-font': ['Source Sans Pro Bold'], 'text-size': 12.5,
               'text-anchor': 'left', 'text-offset': [0.9, 0], 'text-optional': true},
      paint: {'text-color': '#f3c9d1', 'text-halo-color': 'rgba(10,18,14,.95)', 'text-halo-width': 1.6}});
  }
  // Kalles fra kartets klikk-håndterer før landsby og lieu-dit
  kartKlikk(e) {
    const f = this.ui.map.queryRenderedFeatures(e.point, {layers: ['logg-produsent', 'logg-produsent-navn'].filter(l => this.ui.map.getLayer(l))})[0];
    if (!f) return false;
    this.ui.vis(this.produsentVisning, f.properties.id);
    return true;
  }
  kartLag() { return ['logg-produsent', 'logg-produsent-navn']; }

  // ---------- Panel ----------
  kontoVisning() {
    this.ui.markerLieuDit(null);
    if (!this.bruker) {
      return `<p class="kick">Kjeller og logg</p><h2>Logg inn</h2>
      <p class="lead">Kjellerlogg, smaksnotater og bilder er private og vises bare når du er logget inn.</p>
      <form id="loggInn" class="skjema">
        <label>E-post<input name="epost" type="email" autocomplete="username" required></label>
        <label>Passord<input name="passord" type="password" autocomplete="current-password" required></label>
        <button class="btn pri" type="submit">Logg inn</button>
        <p class="muted" id="loggInnSvar" role="status">${esc(this.melding || '')}</p>
      </form>`;
    }
    const v = this.d.viner, h = this.d.hendelser;
    const iKjeller = v.filter(x => x.kjeller > 0).sort((a, b) => a.produsent.localeCompare(b.produsent, 'fr'));
    const drukket = h.filter(x => x.type === 'drukket').sort((a, b) => (b.dato || '').localeCompare(a.dato || ''));
    const prod = this.d.produsenter.slice().sort((a, b) => a.navn.localeCompare(b.navn, 'fr'));
    return `<p class="kick">Kjeller og logg</p><h2>Min kjeller</h2>
    ${this.melding ? `<p class="muted">${esc(this.melding)}</p>` : ''}
    <div class="handlinger venstre"><button class="btn pri" data-ny-vin>+ Flaske</button><button class="btn" data-ny-produsent>+ Produsent</button></div>
    <div class="facts"><div><b>${iKjeller.reduce((s, x) => s + x.kjeller, 0)}</b><small>flasker i kjelleren</small></div>
      <div><b>${drukket.reduce((s, x) => s + x.antall, 0)}</b><small>drukket</small></div>
      <div><b>${prod.length}</b><small>produsenter</small></div></div>
    <h3>I kjelleren</h3>${iKjeller.length ? `<ul class="list">${iKjeller.map(x => this.vinRad(x, `${x.kjeller} fl.`)).join('')}</ul>` : '<p class="muted">Ingen flasker i kjelleren.</p>'}
    <h3>Sist drukket</h3>${drukket.length ? `<ul class="list">${drukket.slice(0, 15).map(e => {
      const x = this.V(e.vin_id); return x ? this.vinRad(x, dato(e.dato) + (e.karakter ? ` · ${e.karakter} p` : '')) : '';
    }).join('')}</ul>` : '<p class="muted">Ingenting registrert ennå.</p>'}
    <h3>Produsenter</h3><ul class="list">${prod.map(p => `<li><button data-produsent="${p.id}">${esc(p.navn)}<small>${esc(this.ui.landsbyNavn(p.landsby_insee) || '')}</small></button></li>`).join('')}</ul>
    <p class="credits">Logget inn som ${esc(this.bruker.email)}. <button class="back" style="margin:0;font-size:12px" data-loggut>Logg ut</button></p>`;
  }
  vinRad(v, høyre) {
    return `<li><button data-vin="${v.id}"><span><b style="font-weight:600">${esc(v.produsent)}</b> ${esc(vinTittel(v))}</span><small>${esc(høyre)}</small></button></li>`;
  }

  produsentVisning(id) {
    this.ui.markerLieuDit(null);
    const p = this.P(id);
    if (!p) return '<p class="muted">Fant ikke produsenten.</p>';
    const cuv = this.d.cuveer.filter(c => c.produsent_id === id).sort((a, b) => a.navn.localeCompare(b.navn, 'fr'));
    const viner = this.d.viner.filter(v => v.produsent_id === id);
    const lb = [...new Set([p.landsby_insee, ...p.landsbyer_insee].filter(Boolean))];
    return `<p class="kick">Produsent</p><h2>${esc(p.navn)}</h2>
    ${p.landsby_insee ? `<p>${this.landsbyLenke(p.landsby_insee)}</p>` : ''}
    <div class="handlinger venstre"><button class="btn pri" data-ny-vin="${p.id}">+ Flaske</button><button class="btn" data-rediger-produsent="${p.id}">Rediger</button></div>
    ${this.fakta([[p.etablert, 'etablert'], [p.areal, 'areal'], [p.dyrking, 'dyrking']])}
    ${p.om ? `<p>${esc(p.om)}</p>` : ''}
    ${lb.length > 1 ? `<h3>Vinmarker i</h3><div class="chips">${lb.map(i => `<button data-landsby-insee="${i}">${esc(this.ui.landsbyNavn(i) || i)}</button>`).join('')}</div>` : ''}
    ${viner.length ? `<h3>Dine viner</h3><ul class="list">${viner.map(v => this.vinRad(v, v.kjeller ? `${v.kjeller} fl.` : '')).join('')}</ul>` : ''}
    ${cuv.length ? `<h3>Cuvéer</h3><ul class="list cuveer">${cuv.map(c => `<li><div><b>${esc(c.navn)}</b><small>${esc([c.stil, c.druer, c.lieu_dit, this.ui.landsbyNavn(c.landsby_insee), c.dosage && `dosage ${c.dosage}`].filter(Boolean).join(' · '))}</small>${c.notater ? `<p class="muted">${esc(c.notater)}</p>` : ''}</div></li>`).join('')}</ul>` : ''}
    ${this.kilder(p.kilder)}
    <p><button class="back slett" data-slett-produsent="${p.id}">Slett produsent</button></p>`;
  }
  kilder(k) {
    if (!Array.isArray(k) || !k.length) return '';
    const lenker = k.map(x => typeof x === 'string' ? x : x && (x.url || x.href)).filter(u => /^https?:\/\//.test(u || ''));
    return lenker.length ? `<p class="credits">Kilder: ${lenker.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(new URL(u).hostname)}</a>`).join(', ')}</p>` : '';
  }

  vinVisning(id) {
    setTimeout(() => this.skjema.fyllBilder(), 0);   // bildene får midlertidige lenker etter tegning
    const v = this.V(id);
    if (!v) return '<p class="muted">Fant ikke vinen.</p>';
    const p = this.P(v.produsent_id);
    const lb = this.vinLandsby(v);
    const ld = this.vinLieuDit(v);
    this.ui.markerLieuDit(ld);   // lieu-diten lyser opp i kartet mens vinen er åpen
    const hs = this.hendelserFor(id);
    const tek = [['Druer', v.druer], ['Basisår', v.basisaar], ['Dosage', v.dosage != null ? `${tall(+v.dosage)} g/l` : ''],
      ['Dosagekategori', v.dosagekategori], ['Degorgert', v.degorgert], ['Vinifisering', v.vinifisering], ['Reservevin', v.reservevin]].filter(r => r[1]);
    const fakta = this.kjeller ? this.kjeller.faktaFor(v) : [];
    return `${this.fraKjeller === id ? `<button class="back" data-til-kjeller="${v.id}">‹ Tilbake til kjelleren</button>` : ''}
    <p class="kick">${p ? `<button class="back" style="margin:0;font-size:12px;text-transform:uppercase;letter-spacing:.05em" data-produsent="${p.id}">${esc(p.navn)}</button>` : esc(v.produsent)}</p>
    <h2>${esc(vinTittel(v))}</h2>
    <p>${[lb && this.landsbyLenke(lb), ...(ld ? ld.navner.map(n => `<button class="back" style="margin:0" data-lieu-dit="${esc(n)}" data-insee="${esc(ld.insee || '')}">${esc(n)} ›</button>`) : []), v.stil && esc(v.stil)].filter(Boolean).join(' · ')}</p>
    <div class="handlinger venstre"><button class="btn pri" data-drukket="${v.id}">Drukket en</button><button class="btn" data-kjopt="${v.id}">Kjøpt flere</button><button class="btn" data-rediger-vin="${v.id}">Rediger</button></div>
    ${this.fakta([[String(v.kjeller), 'i kjelleren'], [String(hs.filter(h => h.type === 'drukket').reduce((s, h) => s + h.antall, 0)), 'drukket']])}
    ${this.skjema.galleri(this.d.bilder.filter(b => b.vin_id === id && !b.hendelse_id))}
    ${tek.length ? `<dl class="tek">${tek.map(([k, x]) => `<dt>${k}</dt><dd>${esc(x)}</dd>`).join('')}</dl>` : ''}
    ${v.notater ? `<p>${esc(v.notater)}</p>` : ''}
    ${fakta.length ? `<h3>Om champagnen</h3>${this.kjeller.om(v)}` : ''}
    <h3>Historikk</h3>${hs.length ? `<ul class="hist">${hs.map(h => this.hendelseRad(h)).join('')}</ul>` : '<p class="muted">Ingen hendelser.</p>'}
    <p><button class="back slett" data-slett-vin="${v.id}">Slett vinen</button></p>`;
  }
  hendelseRad(h) {
    const hva = h.type === 'kjopt' ? `Kjøpt ${h.antall} fl.` : `Drukket${h.kilde === 'kjeller' ? ' fra kjelleren' : h.kilde === 'ute' ? ' ute' : ''}`;
    const detaljer = [h.sted, h.personer && `med ${h.personer}`, kr(h.pris, h.valuta)].filter(Boolean).map(esc).join(' · ');
    return `<li><div><b>${hva}</b> <span class="muted">${dato(h.dato)}</span> ${poeng(h.karakter)}</div>
      ${detaljer ? `<div class="muted">${detaljer}</div>` : ''}${h.notater ? `<p>${esc(h.notater)}</p>` : ''}
      ${this.skjema.galleri(this.d.bilder.filter(b => b.hendelse_id === h.id))}
      <div class="handlinger venstre"><button class="back liten" data-rediger-hendelse="${h.id}">Rediger</button><button class="back slett liten" data-slett-hendelse="${h.id}">Slett</button></div></li>`;
  }

  landsbyLenke(insee) {
    return `<button class="back" style="margin:0" data-landsby-insee="${esc(insee)}">${esc(this.ui.landsbyNavn(insee) || insee)} ›</button>`;
  }
  fakta(rader) {
    const r = rader.filter(x => x[0]);
    return r.length ? `<div class="facts">${r.map(([v, l]) => `<div><b class="liten">${esc(v)}</b><small>${l}</small></div>`).join('')}</div>` : '';
  }

  // Tillegg nederst i landsby- og kommunepanelet
  landsbyHtml(insee) {
    if (!this.bruker) return '';
    const prod = this.d.produsenter.filter(p => p.landsby_insee === insee || (p.landsbyer_insee || []).includes(insee));
    const viner = this.d.viner.filter(v => this.vinLandsby(v) === insee);
    return (prod.length ? `<h3>Produsenter</h3><ul class="list">${prod.map(p => `<li><button data-produsent="${p.id}">${esc(p.navn)}<small>${p.landsby_insee === insee ? 'hjemlandsby' : 'vinmarker her'}</small></button></li>`).join('')}</ul>` : '') +
      (viner.length ? `<h3>Dine viner herfra</h3><ul class="list">${viner.map(v => this.vinRad(v, v.kjeller ? `${v.kjeller} fl.` : '')).join('')}</ul>` : '') +
      '';
  }

  // ---------- Hendelser i panelet ----------
  klikk(b) {
    if (this.skjema.klikk(b)) return true;
    const d = b.dataset;
    if (d.produsent) { this.flyTil(this.P(d.produsent)?.landsby_insee); this.ui.vis(this.produsentVisning, d.produsent); return true; }
    if (d.tilKjeller) { this.kjeller.vis(d.tilKjeller); return true; }
    if (d.vin) { this.flyTil(this.vinLandsby(this.V(d.vin) || {})); this.ui.vis(this.vinVisning, d.vin); return true; }
    if (d.landsbyInsee) { this.ui.velgKommune(d.landsbyInsee); return true; }
    if (d.lieuDit) { this.ui.finnLieuDit(d.insee, d.lieuDit); return true; }
    if ('loggut' in d) { this.db.auth.signOut(); this.melding = ''; this.ui.vis(this.kontoVisning); return true; }
    return false;
  }
  async send(e) {
    if (await this.skjema.send(e)) return;
    if (e.target.id !== 'loggInn') return;
    e.preventDefault();
    const f = e.target, svar = f.querySelector('#loggInnSvar'), knapp = f.querySelector('button');
    knapp.disabled = true; svar.textContent = 'Logger inn …';
    const {error} = await this.db.auth.signInWithPassword({email: f.epost.value.trim(), password: f.passord.value});
    knapp.disabled = false;
    if (error) { svar.textContent = error.message === 'Invalid login credentials' ? 'Feil e-post eller passord.' : error.message; return; }
    this.melding = '';
    // onAuthStateChange laster loggen og viser kjelleren
  }
}
