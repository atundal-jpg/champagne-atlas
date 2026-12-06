// Én søkelinje for underregioner, landsbyer, kommuner og lieux-dits.
// Tolerant: aksenter og bindestreker ignoreres, «Champagne»/«Domaine» i søket hoppes over,
// og små skrivefeil godtas når det ikke finnes vanlige treff.
import {norm, esc, avstand} from './tekst.js';

const STOPP = new Set(['champagne', 'domaine', 'maison']);
// Rangering av typer når treffene ellers er like gode
const TYPEVEKT = {region: 0, landsby: 1, produsent: 1, vin: 1, kommune: 2, ld: 3, ldx: 4};

export class Sok {
  constructor() { this.poster = []; }

  // post: {type, navn, under, data}
  legg(poster) {
    for (const p of poster) {
      p.n = norm(p.navn);
      p.ord = p.n.split(' ');
      this.poster.push(p);
    }
  }

  fjern(hvis) { this.poster = this.poster.filter(p => !hvis(p)); }

  finn(q, maks = 30) {
    let ord = norm(q).split(' ').filter(Boolean);
    if (ord.length > 1) ord = ord.filter(o => !STOPP.has(o)) ;
    const nq = ord.join(' ');
    if (nq.length < 2) return [];
    const treff = [];
    for (const p of this.poster) {
      let s;
      if (p.n === nq) s = 0;
      else if (p.n.startsWith(nq)) s = 1;
      else if (p.ord.some(o => o.startsWith(nq))) s = 2;
      else if (nq.length >= 3 && p.n.includes(nq)) s = 3;
      else if (ord.length > 1 && ord.every(o => p.ord.some(w => w.startsWith(o)))) s = 3;
      else continue;
      treff.push([s, p]);
    }
    // Skrivefeil: bare når det er få vanlige treff og søket er langt nok
    if (treff.length < 8 && nq.length >= 4) {
      const max = nq.length >= 7 ? 2 : 1;
      const har = new Set(treff.map(t => t[1]));
      for (const p of this.poster) {
        if (har.has(p)) continue;
        if (avstand(nq, p.n.slice(0, nq.length), max) <= max ||
            p.ord.some(w => w.length >= 4 && avstand(nq, w, max) <= max)) treff.push([4, p]);
      }
    }
    treff.sort((a, b) => a[0] - b[0] || TYPEVEKT[a[1].type] - TYPEVEKT[b[1].type] || a[1].n.length - b[1].n.length);
    return treff.slice(0, maks).map(t => t[1]);
  }
}

// Kobler søkefeltet til en Sok-indeks. velg(post) kalles ved klikk eller Enter.
export function kobleSokefelt(input, liste, sok, velg) {
  let aktiv = -1, treff = [], timer;
  const boks = input.parentElement;
  const lukk = () => { liste.classList.remove('on'); boks.setAttribute('aria-expanded', 'false'); aktiv = -1; };
  const marker = () => [...liste.children].forEach((b, i) => {
    b.classList.toggle('act', i === aktiv);
    b.setAttribute('aria-selected', i === aktiv);
    if (i === aktiv) b.scrollIntoView({block: 'nearest'});
  });
  const vis = () => {
    treff = sok.finn(input.value);
    aktiv = -1;
    if (norm(input.value).length < 2) return lukk();
    liste.innerHTML = treff.length
      ? treff.map((p, i) => `<button type="button" role="option" data-i="${i}"><b>${esc(p.navn)}</b><span>${esc(p.under)}</span></button>`).join('')
      : '<div class="none">Ingen treff</div>';
    liste.classList.add('on');
    boks.setAttribute('aria-expanded', 'true');
  };
  const ta = i => { const p = treff[i]; if (!p) return; input.value = p.navn; lukk(); input.blur(); velg(p); };

  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(vis, 60); });
  input.addEventListener('focus', () => { if (input.value) vis(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { aktiv = Math.min(aktiv + 1, treff.length - 1); marker(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { aktiv = Math.max(aktiv - 1, 0); marker(); e.preventDefault(); }
    else if (e.key === 'Enter') { clearTimeout(timer); if (!liste.classList.contains('on')) vis(); ta(Math.max(aktiv, 0)); e.preventDefault(); }
    else if (e.key === 'Escape') { lukk(); input.blur(); }
  });
  liste.addEventListener('mousedown', e => e.preventDefault());
  liste.addEventListener('click', e => { const b = e.target.closest('button'); if (b) ta(+b.dataset.i); });
  input.addEventListener('blur', () => setTimeout(lukk, 100));
  document.addEventListener('keydown', e => {
    if (e.key === '/' && document.activeElement !== input && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
      input.focus(); e.preventDefault();
    }
  });
}
