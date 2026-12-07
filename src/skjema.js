// Skjemaer for loggen: ny/rediger vin, kjøpt/drukket, produsent med cuvéer, og bilder.
// Skjemaene vises i panelet og lagrer rett i Supabase; RLS sørger for at alt eies av den innloggede.
import {esc, norm} from './tekst.js';

export const STILER = ['Blanc de Blancs', 'Blanc de Noirs', 'Assemblage', 'Rosé', 'Rosé de saignée', 'Coteaux Champenois', 'Annet'];
export const DOSERING = ['Brut Nature', 'Extra Brut', 'Brut', 'Extra Dry', 'Sec', 'Demi-Sec', 'Doux'];
const STOPP = /\b(champagne|domaine|maison)\b/g;
const nøkkel = s => norm(s).replace(STOPP, ' ').replace(/\s+/g, ' ').trim();
const idag = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const tallEllerNull = s => { const t = String(s ?? '').replace(',', '.').replace(/\s/g, '').trim(); return t && !isNaN(+t) ? +t : null; };
const tekst = s => { const t = String(s ?? '').trim(); return t || null; };
// crypto.randomUUID finnes bare på https; reserve for lokal testing over http
const nyId = () => crypto.randomUUID ? crypto.randomUUID()
  : [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
// Feil i det du har fylt inn: vises i skjemaet, logges ikke
class Brukerfeil extends Error {}
const valg = (liste, valgt) => ['', ...liste].map(x => `<option${x === (valgt || '') ? ' selected' : ''}>${esc(x)}</option>`).join('');

export class Skjema {
  constructor(logg) {
    this.l = logg;
    this.ui = logg.ui;
    this.vinSkjema = this.vinSkjema.bind(this);
    this.hendelseSkjema = this.hendelseSkjema.bind(this);
    this.produsentSkjema = this.produsentSkjema.bind(this);
    [this.vinSkjema, this.hendelseSkjema, this.produsentSkjema].forEach(f => logg.visninger.add(f));
    this.urler = new Map();          // sti -> {url, til}
    const view = document.getElementById('view');
    view.addEventListener('input', e => this.endret(e));
    view.addEventListener('change', e => this.endret(e));
  }

  // ---------- Felles felt ----------
  landsbyFelt(navn, insee, etikett = 'Landsby') {
    return `<label>${etikett}<input name="${navn}" list="dl-landsby" value="${esc(this.ui.landsbyNavn(insee) || '')}" autocomplete="off"></label>`;
  }
  landsbyListe() {
    return `<datalist id="dl-landsby">${this.ui.landsbyValg().map(x => `<option value="${esc(x.navn)}">`).join('')}</datalist>`;
  }
  // Navn i landsbyfeltet -> INSEE. Tomt felt gir null; ukjent navn gir undefined.
  insee(navn) {
    const n = norm(navn);
    if (!n) return null;
    const t = this.ui.landsbyValg().find(x => norm(x.navn) === n);
    return t ? t.insee : undefined;
  }
  bildeFelt(etikett) {
    return `<label class="bildevalg">${etikett}<input type="file" name="bilder" accept="image/*" multiple></label><div class="forhånd"></div>`;
  }
  // h: eksisterende hendelse ved redigering (feltene fylles ut), ellers tom
  hendelseFelt(type, kildeStandard = 'ute', h = null) {
    const v = n => esc(h && h[n] != null ? String(h[n]) : '');
    const dag = h ? v('dato') : idag();
    if (type === 'kjopt') {
      return `<div class="rad2">
        <label>Antall flasker<input name="antall" type="number" min="1" step="1" value="${h ? v('antall') : 1}" inputmode="numeric"></label>
        <label>Dato<input name="dato" type="date" value="${dag}"></label></div>
      <div class="rad2"><label>Pris per flaske (kr)<input name="pris" inputmode="decimal" value="${v('pris')}"></label>
        <label>Kjøpt hvor<input name="sted" placeholder="Butikk, importør …" value="${v('sted')}"></label></div>
      ${h ? this.bildeFelt('Flere bilder') : ''}`;
    }
    const kilde = h ? h.kilde : kildeStandard;
    return `<fieldset class="seg"><legend>Hvor kom flasken fra?</legend>
        <label><input type="radio" name="kilde" value="kjeller"${kilde === 'kjeller' ? ' checked' : ''}><span>Fra kjelleren</span></label>
        <label><input type="radio" name="kilde" value="ute"${kilde === 'ute' ? ' checked' : ''}><span>Drukket ute</span></label>
        <label><input type="radio" name="kilde" value="annet"${kilde === 'annet' ? ' checked' : ''}><span>Annet</span></label></fieldset>
      <div class="rad2"><label>Dato<input name="dato" type="date" value="${dag}"></label>
        <label>Hvor<input name="sted" placeholder="Hjemme, restaurant …" value="${v('sted')}"></label></div>
      <label>Delt med<input name="personer" value="${v('personer')}"></label>
      <label>Poeng (50–100)<input name="karakter" type="number" min="50" max="100" step="1" inputmode="numeric" placeholder="F.eks. 92" value="${v('karakter')}"></label>
      <label>Smaksnotater<textarea name="notater" rows="3">${v('notater')}</textarea></label>
      <label>Pris (kr)<input name="pris" inputmode="decimal" placeholder="Hvis drukket ute" value="${v('pris')}"></label>
      ${this.bildeFelt(h ? 'Flere bilder' : 'Bilder av flaske og glass')}`;
  }
  knapper(tekstLagre = 'Lagre') {
    return `<p class="feil" role="alert"></p><div class="handlinger"><button type="button" class="btn" data-avbryt>Avbryt</button><button type="submit" class="btn pri">${tekstLagre}</button></div>`;
  }

  // ---------- Vin ----------
  vinSkjema(id, forhånd = {}) {
    const v = id ? this.l.V(id) : {...forhånd};
    if (id && !v) return '<p class="muted">Fant ikke vinen.</p>';
    const p = this.l.P(v.produsent_id);
    const prod = this.l.d.produsenter.slice().sort((a, b) => a.navn.localeCompare(b.navn, 'fr'));
    return `<p class="kick">${id ? 'Rediger vin' : 'Ny flaske'}</p><h2>${id ? esc(v.produsent) : 'Legg til flaske'}</h2>
    <form id="vinSkjema" class="skjema" data-id="${esc(id || '')}">
      <label>Produsent<input name="produsent" list="dl-prod" value="${esc(v.produsent || (p && p.navn) || '')}" required autocomplete="off"></label>
      <datalist id="dl-prod">${prod.map(x => `<option value="${esc(x.navn)}">`).join('')}</datalist>
      <label>Cuvée<input name="cuvee" list="dl-cuv" value="${esc(v.cuvee || '')}" autocomplete="off"></label><datalist id="dl-cuv">${this.cuveValg(v.produsent || (p && p.navn))}</datalist>
      <div class="rad2"><label>Årgang<input name="aargang" value="${esc(v.aargang || '')}" placeholder="2019 eller NV"></label>
        <label>Basisår<input name="basisaar" value="${esc(v.basisaar || '')}"></label></div>
      <div class="rad2">${this.landsbyFelt('landsby', v.landsby_insee)}
        <label title="Flere lieux-dits skilles med semikolon">Lieu-dit (flere: skill med ;)<input name="lieu_dit" list="dl-ld" value="${esc(v.lieu_dit || '')}" autocomplete="off"></label></div>
      ${this.landsbyListe()}<datalist id="dl-ld">${this.ldValg(v.landsby_insee)}</datalist>
      <div class="rad2"><label>Stil<select name="stil">${valg(STILER, v.stil)}</select></label>
        <label>Druer<input name="druer" value="${esc(v.druer || '')}"></label></div>
      <div class="rad2"><label>Dosage (g/l)<input name="dosage" inputmode="decimal" value="${esc(v.dosage ?? '')}"></label>
        <label>Dosagekategori<select name="dosagekategori">${valg(DOSERING, v.dosagekategori)}</select></label></div>
      <div class="rad2"><label>Degorgert<input name="degorgert" value="${esc(v.degorgert || '')}" placeholder="f.eks. 03/2025"></label>
        <label>Reservevin<input name="reservevin" value="${esc(v.reservevin || '')}"></label></div>
      <label>Vinifisering<textarea name="vinifisering" rows="2" placeholder="Fat/stål, malolaktisk, tid på bunnfall …">${esc(v.vinifisering || '')}</textarea></label>
      <label>Notater<textarea name="notater" rows="2">${esc(v.notater || '')}</textarea></label>
      ${this.bildeFelt('Bilder av etiketten')}
      ${id ? '' : `<fieldset class="seg" id="hvaSkjedde"><legend>Hva har skjedd med flasken?</legend>
        <label><input type="radio" name="type" value="kjopt" checked><span>Kjøpt til kjelleren</span></label>
        <label><input type="radio" name="type" value="drukket"><span>Drukket</span></label>
        <label><input type="radio" name="type" value="ingen"><span>Bare lagre vinen</span></label></fieldset>
        <div data-for="kjopt">${this.hendelseFelt('kjopt')}</div>
        <div data-for="drukket" hidden>${this.hendelseFelt('drukket', 'ute')}</div>`}
      ${this.knapper()}
    </form>`;
  }
  cuveValg(produsentNavn) {
    const p = this.finnProdusent(produsentNavn);
    return p ? this.l.d.cuveer.filter(c => c.produsent_id === p.id).map(c => `<option value="${esc(c.navn)}">`).join('') : '';
  }
  ldValg(insee) { return insee ? this.ui.lieuxDits(insee).map(n => `<option value="${esc(n)}">`).join('') : ''; }
  finnProdusent(navn) {
    const k = nøkkel(navn || '');
    return k ? this.l.d.produsenter.find(p => nøkkel(p.navn) === k) : null;
  }

  // Oppdater forslag mens du skriver: cuvéer for produsenten, lieux-dits for landsbyen, felt fra kjent cuvée
  endret(e) {
    const f = e.target.form, n = e.target.name;
    if (!f) return;
    if (n === 'bilder' && e.type === 'change') return this.visForhånd(e.target);
    if (f.id === 'vinSkjema') {
      if (n === 'produsent') f.querySelector('#dl-cuv').innerHTML = this.cuveValg(e.target.value);
      if (n === 'landsby') { const i = this.insee(e.target.value); f.querySelector('#dl-ld').innerHTML = this.ldValg(i); }
      if (n === 'cuvee' && e.type === 'change') {
        const p = this.finnProdusent(f.produsent.value);
        const c = p && this.l.d.cuveer.find(x => x.produsent_id === p.id && norm(x.navn) === norm(e.target.value));
        if (c) {
          for (const [felt, verdi] of [['stil', c.stil], ['druer', c.druer], ['lieu_dit', c.lieu_dit]]) if (verdi && !f[felt].value) f[felt].value = verdi;
          if (c.landsby_insee && !f.landsby.value) { f.landsby.value = this.ui.landsbyNavn(c.landsby_insee); f.querySelector('#dl-ld').innerHTML = this.ldValg(c.landsby_insee); }
          const dk = DOSERING.find(d => norm(c.dosage || '').includes(norm(d)));
          if (dk && !f.dosagekategori.value) f.dosagekategori.value = dk;
        }
        if (p && !f.landsby.value && p.landsby_insee) f.landsby.value = this.ui.landsbyNavn(p.landsby_insee);
      }
      if (n === 'type') f.querySelectorAll('[data-for]').forEach(d => { d.hidden = d.dataset.for !== f.type.value; });
    }
  }
  visForhånd(input) {
    const boks = input.closest('label').nextElementSibling;
    boks.innerHTML = '';
    for (const fil of input.files) {
      const img = document.createElement('img');
      img.src = URL.createObjectURL(fil); img.alt = '';
      boks.append(img);
    }
  }

  // ---------- Hendelse (drukket / kjøpt flere) ----------
  hendelseSkjema(vinId, type, hendelseId = null) {
    const v = this.l.V(vinId);
    if (!v) return '<p class="muted">Fant ikke vinen.</p>';
    const h = hendelseId ? this.l.d.hendelser.find(x => x.id === hendelseId) : null;
    const tittel = h ? (type === 'kjopt' ? 'Rediger kjøp' : 'Rediger drukket') : (type === 'kjopt' ? 'Kjøpt flere' : 'Drukket');
    return `<p class="kick">${esc(v.produsent)}</p><h2>${tittel}</h2>
    <p class="muted">${esc([v.cuvee, v.aargang].filter(Boolean).join(' '))}${v.kjeller ? ` · ${v.kjeller} i kjelleren` : ''}</p>
    <form id="hendelseSkjema" class="skjema" data-vin="${esc(vinId)}" data-type="${type}"${h ? ` data-id="${esc(h.id)}"` : ''}>
      ${this.hendelseFelt(type, v.kjeller > 0 ? 'kjeller' : 'ute', h)}
      ${this.knapper()}
    </form>`;
  }
  lesHendelse(f, type) {
    const kilde = type === 'drukket' ? (f.querySelector('[name=kilde]:checked') || {}).value || null : null;
    const karakter = type === 'drukket' && f.karakter && f.karakter.value.trim() ? Number(f.karakter.value) : null;
    if (karakter != null && !(Number.isInteger(karakter) && karakter >= 50 && karakter <= 100)) throw new Brukerfeil('Poengene må være et helt tall mellom 50 og 100.');
    const antall = type === 'kjopt' ? Math.max(1, parseInt(f.antall.value, 10) || 1) : 1;
    const pris = tallEllerNull(f.pris.value);
    if (f.pris.value.trim() && pris == null) throw new Brukerfeil('Prisen må være et tall.');
    return {type, antall, dato: f.dato.value || null, pris, sted: tekst(f.sted.value), kilde,
            personer: type === 'drukket' ? tekst(f.personer.value) : null, karakter,
            notater: type === 'drukket' ? tekst(f.notater.value) : null};
  }

  // ---------- Produsent ----------
  produsentSkjema(id) {
    const p = id ? this.l.P(id) : {navn: '', landsbyer_insee: []};
    if (!p) return '<p class="muted">Fant ikke produsenten.</p>';
    const cuv = id ? this.l.d.cuveer.filter(c => c.produsent_id === id).sort((a, b) => a.navn.localeCompare(b.navn, 'fr')) : [];
    return `<p class="kick">${id ? 'Rediger produsent' : 'Ny produsent'}</p><h2>${id ? esc(p.navn) : 'Legg til produsent'}</h2>
    <form id="produsentSkjema" class="skjema" data-id="${esc(id || '')}">
      <label>Navn<input name="navn" value="${esc(p.navn)}" required></label>
      ${this.landsbyFelt('landsby', p.landsby_insee, 'Hjemlandsby')}
      <label>Vinmarker i (kommaseparert)<input name="landsbyer" value="${esc((p.landsbyer_insee || []).map(i => this.ui.landsbyNavn(i)).filter(Boolean).join(', '))}"></label>
      ${this.landsbyListe()}
      <div class="rad2"><label>Etablert<input name="etablert" value="${esc(p.etablert || '')}"></label>
        <label>Areal<input name="areal" value="${esc(p.areal || '')}"></label></div>
      <label>Dyrking<input name="dyrking" value="${esc(p.dyrking || '')}"></label>
      <label>Om produsenten<textarea name="om" rows="4">${esc(p.om || '')}</textarea></label>
      <label class="rad-avkrysning"><input type="checkbox" name="vis" ${p.vis_i_kartet === false ? '' : 'checked'}> Vis på kartet</label>
      <h3>Cuvéer</h3>
      ${cuv.length ? `<ul class="list cuveer">${cuv.map(c => `<li><label class="rad-avkrysning"><input type="checkbox" name="fjern" value="${c.id}"> Fjern <b>${esc(c.navn)}</b></label></li>`).join('')}</ul>` : ''}
      <div class="nycuvee">
        <div class="rad2"><label>Ny cuvée<input name="c_navn"></label><label>Stil<select name="c_stil">${valg(STILER)}</select></label></div>
        <div class="rad2">${this.landsbyFelt('c_landsby', null)}<label>Lieu-dit<input name="c_lieu_dit"></label></div>
        <div class="rad2"><label>Druer<input name="c_druer"></label><label>Dosage<input name="c_dosage"></label></div>
      </div>
      ${this.knapper()}
    </form>`;
  }

  // ---------- Lagring ----------
  async send(e) {
    const f = e.target;
    if (!['vinSkjema', 'hendelseSkjema', 'produsentSkjema'].includes(f.id)) return false;
    e.preventDefault();
    const knapp = f.querySelector('button[type=submit]'), feil = f.querySelector('.feil');
    knapp.disabled = true; feil.textContent = ''; knapp.textContent = 'Lagrer …';
    try {
      if (f.id === 'vinSkjema') await this.lagreVin(f);
      if (f.id === 'hendelseSkjema') await this.lagreHendelse(f);
      if (f.id === 'produsentSkjema') await this.lagreProdusent(f);
    } catch (err) {
      if (!(err instanceof Brukerfeil)) console.error(err);
      feil.textContent = err.message || String(err);
      knapp.disabled = false; knapp.textContent = 'Lagre';
    }
    return true;
  }
  sjekk({data, error}) { if (error) throw new Error(error.message); return data; }

  async lagreVin(f) {
    const id = f.dataset.id || null;
    const lb = this.insee(f.landsby.value);
    if (lb === undefined) throw new Brukerfeil(`Fant ikke landsbyen «${f.landsby.value}». Velg fra listen.`);
    const dosage = tallEllerNull(f.dosage.value);
    if (f.dosage.value.trim() && dosage == null) throw new Brukerfeil('Dosage må være et tall (g/l).');
    const navn = f.produsent.value.trim();
    let p = this.finnProdusent(navn);
    if (!p) p = this.sjekk(await this.l.db.from('produsenter').insert({navn, landsby_insee: lb}).select().single());
    const c = this.l.d.cuveer.find(x => x.produsent_id === p.id && norm(x.navn) === norm(f.cuvee.value));
    const rad = {produsent_id: p.id, produsent: navn, cuvee_id: c ? c.id : null, cuvee: tekst(f.cuvee.value),
      aargang: tekst(f.aargang.value), basisaar: tekst(f.basisaar.value), landsby_insee: lb, lieu_dit: tekst(f.lieu_dit.value),
      stil: tekst(f.stil.value), druer: tekst(f.druer.value), dosage, dosagekategori: tekst(f.dosagekategori.value),
      degorgert: tekst(f.degorgert.value), reservevin: tekst(f.reservevin.value), vinifisering: tekst(f.vinifisering.value),
      notater: tekst(f.notater.value)};
    const type = id ? 'ingen' : f.type.value;
    const hendelse = type === 'ingen' ? null : this.lesHendelse(this.delskjema(f, type), type);
    const vin = id
      ? this.sjekk(await this.l.db.from('viner').update(rad).eq('id', id).select().single())
      : this.sjekk(await this.l.db.from('viner').insert(rad).select().single());
    await this.lastOpp(f.querySelector('[name=bilder]').files, {vin_id: vin.id, type: 'etikett'});
    if (hendelse) {
      const h = this.sjekk(await this.l.db.from('hendelser').insert({...hendelse, vin_id: vin.id}).select().single());
      const inp = f.querySelector(`[data-for=${type}] [name=bilder]`);
      if (inp) await this.lastOpp(inp.files, {vin_id: vin.id, hendelse_id: h.id, type: 'glass'});
    }
    await this.l.last();
    this.ui.erstatt(this.l.vinVisning, vin.id);
  }
  // Feltene for valgt hendelsestype ligger i en egen <div>; gi lesHendelse et objekt med samme feltnavn
  delskjema(f, type) {
    const d = f.querySelector(`[data-for=${type}]`);
    const felt = n => d.querySelector(`[name=${n}]`) || {value: ''};
    return {antall: felt('antall'), dato: felt('dato'), pris: felt('pris'), sted: felt('sted'), personer: felt('personer'),
            notater: felt('notater'), karakter: felt('karakter'), querySelector: s => d.querySelector(s)};
  }
  async lagreHendelse(f) {
    const vinId = f.dataset.vin, type = f.dataset.type, id = f.dataset.id;
    const rad = this.lesHendelse(f, type);
    const h = id
      ? this.sjekk(await this.l.db.from('hendelser').update(rad).eq('id', id).select().single())
      : this.sjekk(await this.l.db.from('hendelser').insert({...rad, vin_id: vinId}).select().single());
    const inp = f.querySelector('[name=bilder]');
    if (inp) await this.lastOpp(inp.files, {vin_id: vinId, hendelse_id: h.id, type: 'glass'});
    await this.l.last();
    this.ui.erstatt(this.l.vinVisning, vinId);
  }
  async lagreProdusent(f) {
    const id = f.dataset.id || null;
    const lb = this.insee(f.landsby.value);
    if (lb === undefined) throw new Brukerfeil(`Fant ikke landsbyen «${f.landsby.value}».`);
    const navnene = f.landsbyer.value.split(',').map(s => s.trim()).filter(Boolean);
    const ukjent = navnene.filter(n => this.insee(n) === undefined);
    if (ukjent.length) throw new Brukerfeil(`Fant ikke: ${ukjent.join(', ')}.`);
    const rad = {navn: f.navn.value.trim(), landsby_insee: lb, landsbyer_insee: navnene.map(n => this.insee(n)),
      etablert: tekst(f.etablert.value), areal: tekst(f.areal.value), dyrking: tekst(f.dyrking.value), om: tekst(f.om.value),
      vis_i_kartet: f.vis.checked};
    const p = id
      ? this.sjekk(await this.l.db.from('produsenter').update(rad).eq('id', id).select().single())
      : this.sjekk(await this.l.db.from('produsenter').insert(rad).select().single());
    const fjern = [...f.querySelectorAll('[name=fjern]:checked')].map(x => x.value);
    if (fjern.length) this.sjekk(await this.l.db.from('cuveer').delete().in('id', fjern));
    if (f.c_navn.value.trim()) {
      const cl = this.insee(f.c_landsby.value);
      if (cl === undefined) throw new Brukerfeil(`Fant ikke landsbyen «${f.c_landsby.value}» for cuvéen.`);
      this.sjekk(await this.l.db.from('cuveer').insert({produsent_id: p.id, navn: f.c_navn.value.trim(), stil: tekst(f.c_stil.value),
        landsby_insee: cl, lieu_dit: tekst(f.c_lieu_dit.value), druer: tekst(f.c_druer.value), dosage: tekst(f.c_dosage.value)}));
    }
    await this.l.last();
    this.ui.erstatt(this.l.produsentVisning, p.id);
  }

  // ---------- Sletting ----------
  // To trykk: første gang endres teksten, andre gang slettes det.
  // Det andre trykket må komme etter minst 0,8 s (så et dobbelttrykk ikke sletter)
  // og innen 5 s; ellers går knappen tilbake til vanlig.
  bekreft(b, tekstNå) {
    const t = Number(b.dataset.sikker || 0), nå = Date.now();
    if (t && nå - t >= 800) return true;
    if (t) return false;
    const før = b.textContent;
    b.dataset.sikker = String(nå); b.textContent = tekstNå;
    setTimeout(() => { if (b.isConnected) { delete b.dataset.sikker; b.textContent = før; } }, 5000);
    return false;
  }
  async slettBilderFor(felt, id) {
    const bilder = this.l.d.bilder.filter(x => x[felt] === id);
    if (bilder.length) this.sjekk(await this.l.db.storage.from('bilder').remove(bilder.map(x => x.sti)));
  }
  async slettHendelse(b) {
    if (!this.bekreft(b, 'Trykk igjen for å slette')) return;
    const id = b.dataset.slettHendelse, vin = this.l.d.hendelser.find(h => h.id === id)?.vin_id;
    await this.slettBilderFor('hendelse_id', id);
    this.sjekk(await this.l.db.from('hendelser').delete().eq('id', id));
    await this.l.last();
    this.ui.erstatt(this.l.vinVisning, vin);
  }
  async slettVin(b) {
    if (!this.bekreft(b, 'Trykk igjen for å slette vinen og historikken')) return;
    const id = b.dataset.slettVin;
    await this.slettBilderFor('vin_id', id);
    this.sjekk(await this.l.db.from('viner').delete().eq('id', id));
    await this.l.last();
    this.ui.erstatt(this.l.kontoVisning);
  }
  async slettProdusent(b) {
    if (!this.bekreft(b, 'Trykk igjen for å slette produsenten og cuvéene')) return;
    this.sjekk(await this.l.db.from('produsenter').delete().eq('id', b.dataset.slettProdusent));
    await this.l.last();
    this.ui.erstatt(this.l.kontoVisning);
  }

  // ---------- Bilder ----------
  // Gjør bildet mindre (lengste side 2000 px, JPEG) før opplasting; faller tilbake til originalen
  async krymp(fil) {
    try {
      const bmp = await createImageBitmap(fil, {imageOrientation: 'from-image'});
      const s = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
      return blob ? {blob, ext: 'jpg', type: 'image/jpeg'} : null;
    } catch { return null; }
  }
  async lastOpp(filer, kobling) {
    for (const fil of filer || []) {
      const k = await this.krymp(fil) || {blob: fil, ext: (fil.name.split('.').pop() || 'jpg').toLowerCase(), type: fil.type};
      const sti = `${this.l.bruker.id}/${nyId()}.${k.ext}`;
      this.sjekk(await this.l.db.storage.from('bilder').upload(sti, k.blob, {contentType: k.type}));
      this.sjekk(await this.l.db.from('bilder').insert({sti, ...kobling}));
    }
  }
  galleri(bilder) {
    return bilder.length ? `<div class="galleri">${bilder.map(b => `<a data-sti="${esc(b.sti)}" target="_blank" rel="noopener"><img data-sti="${esc(b.sti)}" alt="${esc(b.type)}"></a>`).join('')}</div>` : '';
  }
  // Fyll inn midlertidige lenker (bøtta er privat) etter at panelet, kjelleren eller kartet er tegnet
  async fyllBilder(rot = document.getElementById('view')) {
    const imgs = [...rot.querySelectorAll('img[data-sti]')];
    if (!imgs.length) return;
    const nå = Date.now();
    const mangler = [...new Set(imgs.map(i => i.dataset.sti))].filter(s => !(this.urler.get(s)?.til > nå + 60000));
    if (mangler.length) {
      const {data, error} = await this.l.db.storage.from('bilder').createSignedUrls(mangler, 3600);
      if (error) { console.error(error); return; }
      for (const d of data || []) if (d.signedUrl) this.urler.set(d.path, {url: d.signedUrl, til: nå + 3600 * 1000});
    }
    for (const i of rot.querySelectorAll('img[data-sti]')) {
      const u = this.urler.get(i.dataset.sti);
      if (!u) continue;
      if (i.getAttribute('src') !== u.url) i.src = u.url;
      if (i.parentElement.tagName === 'A') i.parentElement.href = u.url;
    }
  }

  // ---------- Knapper i panelet ----------
  klikk(b) {
    const d = b.dataset;
    if ('nyVin' in d) { this.ui.vis(this.vinSkjema, null, d.nyVin ? {produsent_id: d.nyVin} : {}); return true; }
    if (d.redigerVin) { this.ui.vis(this.vinSkjema, d.redigerVin); return true; }
    if (d.drukket) { this.ui.vis(this.hendelseSkjema, d.drukket, 'drukket'); return true; }
    if (d.kjopt) { this.ui.vis(this.hendelseSkjema, d.kjopt, 'kjopt'); return true; }
    if (d.redigerHendelse) { const h = this.l.d.hendelser.find(x => x.id === d.redigerHendelse);
      if (h) this.ui.vis(this.hendelseSkjema, h.vin_id, h.type, h.id); return true; }
    if ('nyProdusent' in d) { this.ui.vis(this.produsentSkjema, null); return true; }
    if (d.redigerProdusent) { this.ui.vis(this.produsentSkjema, d.redigerProdusent); return true; }
    if ('avbryt' in d) { this.ui.tilbake(); return true; }
    const feil = err => { console.error(err); b.textContent = 'Feil: ' + err.message; };
    if (d.slettHendelse) { this.slettHendelse(b).catch(feil); return true; }
    if (d.slettVin) { this.slettVin(b).catch(feil); return true; }
    if (d.slettProdusent) { this.slettProdusent(b).catch(feil); return true; }
    return false;
  }
}
