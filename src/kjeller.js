// Kjelleren: hjemmesiden når du er logget inn. Én flaske per vin på reoler etter underregion,
// et ark med alle gangene den er drukket, og «Se vinmarken» som flyr kartet dit druene vokser.
import {esc} from './tekst.js';
import {vinTittel} from './logg.js';

const dato = s => s ? new Date(s + 'T12:00').toLocaleDateString('nb-NO', {day: 'numeric', month: 'short', year: 'numeric'}) : '';
const SORTER = [['region', 'Etter region'], ['poeng', 'Høyest poeng'], ['nylig', 'Sist drukket'], ['ofte', 'Flest ganger'], ['kjeller', 'I kjelleren']];
const PER_HYLLE = 8;

// Tegnet flaske for viner uten bilde
const TEGNET = `<svg viewBox="0 0 78 230" aria-hidden="true"><path d="M31 4h16v62c0 22 25 30 25 62v92q0 6-6 6H12q-6 0-6-6v-92c0-32 25-40 25-62z" fill="#1f3326"/>
  <path d="M30 2h18v52H30z" fill="#c9a45a"/><path d="M36 10c0-4 6-4 6 0" stroke="#7d6430" fill="none"/>
  <path d="M10 140h58v58H10z" fill="#efe6d2"/><path d="M60 70c4 10 8 20 8 50" stroke="#ffffff22" stroke-width="3" fill="none"/></svg>`;

// Plasser et bilde slik at utsnittet [x0,y0,x1,y1] fyller rammen, med bunnen av utsnittet nederst
function plasser(img) {
  const u = (img.dataset.utsnitt || '').split(',').map(Number);
  const r = img.parentElement, W = r.clientWidth, H = r.clientHeight, iw = img.naturalWidth, ih = img.naturalHeight;
  if (u.length !== 4 || !iw || !W) return;
  const s = Math.max(W / ((u[2] - u[0]) * iw), H / ((u[3] - u[1]) * ih));
  const w = iw * s, h = ih * s;
  const x = Math.min(0, Math.max(W - w, W / 2 - (u[0] + u[2]) / 2 * w));
  const y = Math.min(0, Math.max(H - h, H - u[3] * h));
  Object.assign(img.style, {position: 'absolute', width: w + 'px', height: h + 'px', left: x + 'px', top: y + 'px', objectFit: 'fill', maxWidth: 'none'});
}

export class Kjeller {
  // ui: {map, region(insee) -> {id, navn, farge} | null, regioner: [{id, navn, farge}], landsbyNavn, ldSted, sted}
  constructor(logg, ui) {
    this.l = logg;
    this.ui = ui;
    this.sort = 'region';
    this.åpen = null;          // vin-id i arket
    this.polaroid = null;
    this.el = document.getElementById('kjeller');
    this.hyller = document.getElementById('hyller');
    this.ark = document.getElementById('ark');
    this.slør = document.getElementById('slor');
    this.knapp = document.getElementById('kjellerBtn');
    document.getElementById('sort').innerHTML = SORTER.map(([k, t]) => `<button class="brikke${k === this.sort ? ' på' : ''}" data-sort="${k}">${t}</button>`).join('');
    this.el.addEventListener('load', e => { if (e.target.dataset && e.target.dataset.utsnitt) plasser(e.target); }, true);
    this.el.addEventListener('click', e => this.klikk(e));
    this.slør.addEventListener('click', () => this.lukk());
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && this.åpen) this.lukk(); });
    this.knapp.addEventListener('click', () => this.synlig() ? this.skjul() : this.vis());
    addEventListener('resize', () => this.el.querySelectorAll('img[data-utsnitt]').forEach(i => i.complete && plasser(i)));
  }

  synlig() { return !this.el.hidden; }
  vis(vinId) {
    this.fjernPolaroid();
    this.el.hidden = false;
    this.knapp.textContent = 'Kart';
    this.tegn();
    if (vinId) this.åpne(vinId);
  }
  skjul() {
    this.lukk();
    this.el.hidden = true;
    this.knapp.textContent = 'Kjeller';
  }

  // ---------- Data ----------
  // Én flaske per vin: drukket minst én gang eller i kjelleren
  flasker() {
    const d = this.l.d;
    return d.viner.map(v => {
      const drukket = d.hendelser.filter(h => h.vin_id === v.id && h.type === 'drukket').sort((a, b) => (b.dato || '').localeCompare(a.dato || ''));
      if (!drukket.length && !(v.kjeller > 0)) return null;
      const insee = this.l.vinLandsby(v);
      return {v, drukket, ganger: drukket.reduce((s, h) => s + (h.antall || 1), 0), sist: drukket[0] ? drukket[0].dato || '' : '',
        best: Math.max(0, ...drukket.map(h => h.karakter || 0)), region: this.ui.region(insee), insee, bilde: this.flaskebilde(v, drukket)};
    }).filter(Boolean);
  }
  bilderFor(h) { return this.l.d.bilder.filter(b => b.hendelse_id === h.id); }
  // Siste bilde med flasken; ellers vinens egne bilder; ellers et bilde av samme cuvée i en annen årgang
  flaskebilde(v, drukket) {
    const d = this.l.d, best = l => l.find(b => b.utsnitt) || l[0];
    for (const h of drukket) { const b = best(this.bilderFor(h)); if (b) return {b}; }
    const egne = best(d.bilder.filter(b => b.vin_id === v.id));
    if (egne) return {b: egne};
    const samme = x => x.id !== v.id && x.produsent_id === v.produsent_id && (v.cuvee_id ? x.cuvee_id === v.cuvee_id : (x.cuvee || '') === (v.cuvee || ''));
    const andre = new Set(d.viner.filter(samme).map(x => x.id));
    const annen = best(d.bilder.filter(b => andre.has(b.vin_id)));
    return annen ? {b: annen, annen: d.viner.find(x => x.id === annen.vin_id)} : null;
  }

  // ---------- Reolen ----------
  tegn() {
    if (this.el.hidden) return;
    const sum = document.getElementById('kjellerSum');
    if (!this.l.bruker) {
      sum.textContent = '';
      this.hyller.innerHTML = this.l.klar ? `<div class="tomkjeller"><p>Kjelleren er privat og vises når du er logget inn.</p>
        <button class="knapp" data-logg-inn>Logg inn</button></div>` : '<p class="tomkjeller">Henter kjelleren …</p>';
      return;
    }
    let l = this.flasker();
    const prod = new Set(l.map(f => f.v.produsent_id || f.v.produsent)).size;
    const iKjeller = this.l.d.viner.reduce((s, v) => s + (v.kjeller || 0), 0);
    const drukket = l.reduce((s, f) => s + f.ganger, 0);
    sum.textContent = `${l.length} champagner · ${drukket} drukket · ${iKjeller} i kjelleren · ${prod} produsenter`;
    const etterProdusent = (a, b) => a.v.produsent.localeCompare(b.v.produsent, 'fr') || vinTittel(a.v).localeCompare(vinTittel(b.v), 'fr');
    if (this.sort === 'poeng') l.sort((a, b) => b.best - a.best || etterProdusent(a, b));
    else if (this.sort === 'nylig') l.sort((a, b) => b.sist.localeCompare(a.sist) || etterProdusent(a, b));
    else if (this.sort === 'ofte') l.sort((a, b) => b.ganger - a.ganger || b.sist.localeCompare(a.sist));
    else if (this.sort === 'kjeller') l = l.filter(f => f.v.kjeller > 0).sort((a, b) => b.v.kjeller - a.v.kjeller || etterProdusent(a, b));
    else l.sort(etterProdusent);
    let h = '';
    if (this.sort === 'region') {
      const grupper = [...this.ui.regioner, null].map(r => [r, l.filter(f => (f.region && f.region.id) === (r && r.id))]);
      for (const [r, g] of grupper) if (g.length) h += this.hylle(r ? r.navn : 'Uten underregion ennå', g, r && r.farge);
    } else for (let i = 0; i < l.length; i += PER_HYLLE) h += this.hylle(null, l.slice(i, i + PER_HYLLE));
    this.hyller.innerHTML = h || `<p class="tomkjeller">${this.sort === 'kjeller' ? 'Ingen flasker i kjelleren.' : 'Ingen flasker ennå. Legg inn den første i listen.'}</p>`;
    this.l.skjema.fyllBilder(this.hyller);
  }
  hylle(tittel, flasker, farge) {
    // Litt ekstra luft mellom produsentene på regionhyllene
    const deler = flasker.map((f, i) => (this.sort === 'region' && i && f.v.produsent !== flasker[i - 1].v.produsent ? '<span class="skille"></span>' : '') + this.flaske(f));
    return `<section class="hylle">${tittel ? `<h2>${farge ? `<i style="background:${farge}"></i>` : ''}${esc(tittel)}<small>${flasker.length}</small></h2>` : ''}
      <div class="rad">${deler.join('')}</div><div class="planke"></div></section>`;
  }
  bildeHtml(bi, klasse = '') {
    if (!bi) return `<div class="tegnet">${TEGNET}</div>`;
    const u = bi.b.utsnitt ? ` data-utsnitt="${bi.b.utsnitt.join(',')}"` : '';
    return `<img class="${klasse}" loading="lazy" data-sti="${esc(bi.b.sti)}"${u} alt="">`;
  }
  flaske(f) {
    const v = f.v, bi = f.bilde;
    const etikett = !bi ? `<span class="etikett">${esc(v.produsent)}<br>${esc(v.aargang || '')}</span>` : '';
    return `<button class="flaske" data-kvin="${v.id}" title="${esc(v.produsent + ' ' + vinTittel(v))}">
      <div class="ramme${bi ? '' : ' uten'}">${this.bildeHtml(bi)}${etikett}${f.best ? `<span class="poeng">${f.best} p</span>` : ''}
        ${bi && bi.annen ? `<span class="annen" title="Bilde av ${esc(vinTittel(bi.annen))}">${esc(bi.annen.aargang || 'annen årgang')}</span>` : ''}</div>
      ${f.ganger > 1 ? `<span class="merke">×${f.ganger}</span>` : ''}${v.kjeller > 0 ? `<span class="full">${v.kjeller} i kjeller</span>` : ''}
      <div class="navn">${esc(v.produsent)}<br>${esc(vinTittel(v))}</div></button>`;
  }

  // ---------- Arket ----------
  åpne(vinId) {
    const f = this.flasker().find(x => x.v.id === vinId);
    if (!f) return;
    this.åpen = vinId;
    const v = f.v, ld = this.l.vinLieuDit(v);
    const alle = [...f.drukket.flatMap(h => this.bilderFor(h)), ...this.l.d.bilder.filter(b => b.vin_id === v.id && !b.hendelse_id)];
    const chips = [v.stil, this.ui.landsbyNavn(f.insee), f.region && f.region.navn].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('') +
      (ld ? ld.navner.map(n => `<span class="ld">Lieu-dit: ${esc(n)}</span>`).join('') : '') + (v.kjeller > 0 ? `<span>${v.kjeller} i kjelleren</span>` : '');
    const gang = h => {
      const b = this.bilderFor(h)[0];
      const hvor = h.sted || (h.kilde === 'kjeller' ? 'Hjemme, fra kjelleren' : h.kilde === 'ute' ? 'Ute' : 'Drukket');
      return `<div class="gang">${b ? `<div class="mini">${this.bildeHtml({b})}</div>` : '<div class="mini tom"></div>'}
        <div><div class="hvor">${esc(hvor)}</div><div class="hvem">${[dato(h.dato), h.personer && 'med ' + esc(h.personer)].filter(Boolean).join(' · ')}</div>
        ${h.notater ? `<p class="notat">${esc(h.notater)}</p>` : ''}</div><div class="p">${h.karakter || ''}</div></div>`;
    };
    this.ark.innerHTML = `<div class="håndtak"></div><button class="lukk" data-lukk aria-label="Lukk">✕</button>
      ${alle.length ? `<div class="karusell">${alle.map(b => `<div class="foto"><img loading="lazy" data-sti="${esc(b.sti)}" alt=""></div>`).join('')}</div>`
        : `<div class="karusell"><div class="foto tegnetstor">${TEGNET}</div></div>`}
      <div class="innhold"><h3>${esc(vinTittel(v))}</h3><div class="prod">${esc(v.produsent)}</div><div class="fakta">${chips}</div>
      <h4>${f.ganger ? `Drukket ${f.ganger === 1 ? 'én gang' : f.ganger + ' ganger'}` : 'Ikke drukket ennå'}</h4>
      ${f.drukket.map(gang).join('')}
      <h4>Om champagnen</h4><div class="om">${this.om(v)}</div></div>
      <div class="arkknapper"><button class="knapp" data-vinmark>Se vinmarken →</button><button class="knapp sekundær" data-detaljer>Detaljer og redigering</button></div>`;
    this.ark.classList.add('åpen');
    this.slør.classList.add('åpen');
    this.ark.scrollTop = 0;
    this.l.skjema.fyllBilder(this.ark);
  }
  lukk() {
    this.åpen = null;
    this.ark.classList.remove('åpen');
    this.slør.classList.remove('åpen');
  }
  // Bare godkjente fakta med kilde
  faktaFor(v) {
    return (this.l.d.fakta || []).filter(x => x.godkjent && (x.vin_id === v.id || (v.cuvee_id && x.cuvee_id === v.cuvee_id) || (!x.vin_id && !x.cuvee_id && x.produsent_id === v.produsent_id)))
      .sort((a, b) => (a.vin_id ? 0 : a.cuvee_id ? 1 : 2) - (b.vin_id ? 0 : b.cuvee_id ? 1 : 2) || a.rekkefolge - b.rekkefolge);
  }
  om(v) {
    const l = this.faktaFor(v);
    if (!l.length) return '<p class="tom">Ingen fakta ennå. Fakta hentes fra produsentens nettside og norske importører, og du godkjenner hver linje før den vises her.</p>';
    return l.map(x => `<p>${esc(x.tekst)}<span class="kilde">Kilde: ${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.kilde)}</a>` : esc(x.kilde)}</span></p>`).join('');
  }

  klikk(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.sort) {
      this.sort = d.sort;
      this.el.querySelectorAll('[data-sort]').forEach(x => x.classList.toggle('på', x === b));
      this.tegn();
    }
    else if (d.kvin) this.åpne(d.kvin);
    else if ('lukk' in d) this.lukk();
    else if ('loggInn' in d) { this.skjul(); this.l.ui.vis(this.l.kontoVisning); }
    else if ('vinmark' in d) this.tilVinmarken(this.åpen);
    else if ('detaljer' in d) { const id = this.åpen; this.skjul(); this.l.fraKjeller = id; this.l.flyTilVin(this.l.V(id)); this.l.ui.vis(this.l.vinVisning, id); }
  }

  // ---------- Til vinmarken ----------
  tilVinmarken(vinId) {
    const v = this.l.V(vinId);
    if (!v) return;
    const f = this.flasker().find(x => x.v.id === vinId);
    this.skjul();
    this.l.fraKjeller = vinId;
    this.l.flyTilVin(v);
    this.l.ui.vis(this.l.vinVisning, vinId);
    // Polaroid av ditt siste bilde der vinen kommer fra
    const ld = this.l.vinLieuDit(v);
    const pkt = (ld && ld.navner.map(n => this.ui.ldSted(ld.insee, n)).find(Boolean)) || this.ui.sted(this.l.vinLandsby(v));
    const b = f && f.drukket.map(h => this.bilderFor(h)[0]).find(Boolean) || (f && f.bilde && f.bilde.b);
    if (!pkt || !b) return;
    const el = document.createElement('div');
    el.className = 'polaroid';
    el.innerHTML = `<img data-sti="${esc(b.sti)}" alt=""><i>${esc(f.drukket[0] ? dato(f.drukket[0].dato) : vinTittel(v))}</i>`;
    el.addEventListener('click', () => this.vis(vinId));
    el.title = 'Tilbake til flasken i kjelleren';
    this.polaroid = {vinId, m: new maplibregl.Marker({element: el, anchor: 'bottom-left', offset: [14, -8]}).setLngLat(pkt).addTo(this.ui.map)};
    this.l.skjema.fyllBilder(el);
  }
  fjernPolaroid() { if (this.polaroid) { this.polaroid.m.remove(); this.polaroid = null; } }
  // Kalles etter hver tegning av panelet: polaroiden hører til vinen som er åpen
  panelTegnet(fn, args) {
    if (this.polaroid && !(fn === this.l.vinVisning && args[0] === this.polaroid.vinId)) this.fjernPolaroid();
  }
}
