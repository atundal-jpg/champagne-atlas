// Små hjelpere for tekst: normalisering til søk, HTML-escaping og tallformat.

// Kartfila ble bygget fra en INAO-fil lest som latin-1, så «œ» kan stå som kontrolltegn.
export const fiks = s => (s == null ? '' : String(s)).replace(/\u009c/g, 'œ').replace(/\u008c/g, 'Œ');

export const norm = s => fiks(s).toLowerCase()
  .replace(/œ/g, 'oe').replace(/æ/g, 'ae')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/['\u2019`\u00b4-]/g, ' ').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

export const esc = s => fiks(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

const nf = new Intl.NumberFormat('nb-NO', {maximumFractionDigits: 1});
export const tall = n => nf.format(n);

// Damerau-Levenshtein med tak: returnerer max+1 straks avstanden blir for stor.
export function avstand(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null, prev = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[b.length];
}
