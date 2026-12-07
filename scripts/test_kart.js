// Røyktest av kartet i headless Chromium. Tar skjermbilder og rapporterer feil i konsollen.
// Bruk: node scripts/test_kart.js UTMAPPE
// Lokale filer serveres via page.route (med byte-range for PMTiles), så ingen webserver trengs.
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = process.argv[2] || 'skjermbilder';
const ORIGIN = 'http://atlas.local';
const TYPER = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
               '.geojson': 'application/geo+json', '.pmtiles': 'application/octet-stream', '.png': 'image/png'};

async function serve(route) {
  const url = new URL(route.request().url());
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) return route.fulfill({status: 404, body: 'not found'});
  const type = TYPER[path.extname(file)] || 'application/octet-stream';
  const range = route.request().headers()['range'];
  if (range) {
    const size = fs.statSync(file).size;
    const [, a, b] = range.match(/bytes=(\d+)-(\d*)/);
    const start = +a, end = b ? Math.min(+b, size - 1) : size - 1;
    const fd = fs.openSync(file, 'r'); const buf = Buffer.alloc(end - start + 1);
    fs.readSync(fd, buf, 0, buf.length, start); fs.closeSync(fd);
    return route.fulfill({status: 206, body: buf, headers: {'Content-Type': type,
      'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*'}});
  }
  return route.fulfill({status: 200, body: fs.readFileSync(file), headers: {'Content-Type': type}});
}

const vent = (page, fn, ms = 60000) => page.waitForFunction(fn, null, {timeout: ms});
const idle = async page => {
  await page.waitForTimeout(300);
  await vent(page, () => !window.map.isMoving() && window.map.loaded() && window.map.areTilesLoaded());
  await page.waitForTimeout(500);
};

// Falsk Supabase: innlogging og tabellene, med oppdiktede data
const TESTBRUKER = {id: '00000000-0000-4000-8000-000000000001', email: 'test@example.invalid', aud: 'authenticated', role: 'authenticated'};
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const TESTDATA = {
  produsenter: [{id: 'p1', navn: 'Testprodusent', landsby_insee: '51196', landsbyer_insee: ['51196', '51029'], etablert: '1990',
    areal: '5 ha', dyrking: 'Økologisk', om: 'Oppdiktet produsent for testing.', kilder: [], vis_i_kartet: true}],
  cuveer: [{id: 'c1', produsent_id: 'p1', navn: 'Cuvée Test', stil: 'Blanc de Blancs', druer: 'Chardonnay', landsby_insee: '51196', lieu_dit: 'Les Bionnes'}],
  viner: [{id: 'v1', produsent_id: 'p1', produsent: 'Testprodusent', cuvee: 'Cuvée Test', aargang: '2018', landsby_insee: '51196',
    lieu_dit: 'Les Bionnes; Les Buzons', stil: 'Blanc de Blancs', druer: 'Chardonnay', dosage: 2, dosagekategori: 'Extra Brut', kjeller: 2},
    {id: 'v2', produsent_id: 'p1', produsent: 'Testprodusent', cuvee: 'Cuvée Test', aargang: '2016', landsby_insee: '51196', kjeller: 0},
    {id: 'v3', produsent_id: 'p1', produsent: 'Testprodusent', cuvee: 'Barvin', aargang: 'NV', landsby_insee: '10070', kjeller: 3}],
  hendelser: [{id: 'h1', vin_id: 'v1', type: 'kjopt', dato: '2026-01-10', antall: 3, pris: 450, valuta: 'NOK', sted: 'Testbutikk'},
    {id: 'h2', vin_id: 'v1', type: 'drukket', dato: '2026-05-17', antall: 1, kilde: 'kjeller', personer: 'Testperson', karakter: 91, notater: 'Oppdiktet notat.'},
    {id: 'h3', vin_id: 'v2', type: 'drukket', dato: '2025-12-31', antall: 1, kilde: 'ute', sted: 'Testrestaurant', karakter: 88}],
  bilder: [{id: 'b1', sti: '00000000-0000-4000-8000-000000000001/a.jpg', vin_id: 'v1', hendelse_id: 'h2', type: 'glass', utsnitt: [0.3, 0.1, 0.7, 0.9]}],
  fakta: [{id: 'f1', produsent_id: 'p1', tekst: 'Oppdiktet fakta om produsenten.', kilde: 'Testkilde', url: 'https://example.invalid/', godkjent: true, rekkefolge: 0},
    {id: 'f2', produsent_id: 'p1', tekst: 'Ikke godkjent ennå.', kilde: 'Testkilde', godkjent: false, rekkefolge: 1}]
};
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
async function falskSupabase(page) {
  const db = JSON.parse(JSON.stringify(TESTDATA));
  let nr = 0;
  // Samme regel som triggeren i databasen
  const kjeller = (h, fortegn) => {
    const v = db.viner.find(x => x.id === h.vin_id); if (!v) return;
    const d = h.type === 'kjopt' ? h.antall : h.type === 'drukket' && h.kilde === 'kjeller' ? -h.antall : 0;
    v.kjeller = Math.max(0, (v.kjeller || 0) + fortegn * d);
  };
  const filter = (rader, u) => rader.filter(r => [...u.searchParams].every(([k, v]) => {
    if (k === 'select' || k === 'columns') return true;
    if (v.startsWith('eq.')) return String(r[k]) === v.slice(3);
    if (v.startsWith('in.(')) return v.slice(4, -1).split(',').map(x => x.replace(/"/g, '')).includes(String(r[k]));
    return true;
  }));
  await page.route('https://okytaguxdopkxiezbpcm.supabase.co/**', async route => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    const en = /vnd\.pgrst\.object/.test(req.headers()['accept'] || '');
    const json = (body, status = 200) => route.fulfill({status, body: JSON.stringify(en && Array.isArray(body) ? body[0] : body),
      headers: {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'}});
    if (m === 'OPTIONS') return json({});
    if (u.pathname === '/auth/v1/token') {
      const exp = Math.floor(Date.now() / 1000) + 3600;
      const token = `${b64({alg: 'HS256', typ: 'JWT'})}.${b64({sub: TESTBRUKER.id, exp, role: 'authenticated', email: TESTBRUKER.email})}.sig`;
      return json({access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user: TESTBRUKER});
    }
    if (u.pathname === '/auth/v1/user') return json(TESTBRUKER);
    if (u.pathname.startsWith('/storage/v1/object/sign/bilder') && m === 'POST') {
      const {paths} = JSON.parse(req.postData());
      return json(paths.map(p => ({path: p, signedURL: `/object/sign/bilder/${p}?token=t`, error: null})));
    }
    if (u.pathname.startsWith('/storage/v1/object/sign/')) return route.fulfill({status: 200, body: PNG, headers: {'Content-Type': 'image/png', 'Access-Control-Allow-Origin': '*'}});
    if (u.pathname.startsWith('/storage/v1/object/bilder')) {
      if (m === 'DELETE') return json([]);
      return json({Key: u.pathname.replace('/storage/v1/object/', ''), Id: 'x'});
    }
    const t = u.pathname.replace('/rest/v1/', '');
    if (!db[t]) return json({message: 'ukjent ' + u.pathname}, 404);
    if (m === 'GET') return json(filter(db[t], u));
    if (m === 'POST') {
      const inn = [].concat(JSON.parse(req.postData()));
      const ut = inn.map(r => ({id: `ny${++nr}`, kjeller: t === 'viner' ? 0 : undefined, landsbyer_insee: t === 'produsenter' ? [] : undefined, ...r}));
      db[t].push(...ut);
      if (t === 'hendelser') ut.forEach(h => kjeller(h, 1));
      return json(ut, 201);
    }
    if (m === 'PATCH') {
      const endring = JSON.parse(req.postData()), ut = filter(db[t], u);
      ut.forEach(r => Object.assign(r, endring));
      return json(ut);
    }
    if (m === 'DELETE') {
      const ut = filter(db[t], u);
      if (t === 'hendelser') ut.forEach(h => kjeller(h, -1));
      db[t] = db[t].filter(r => !ut.includes(r));
      if (t === 'viner') db.hendelser = db.hendelser.filter(h => !ut.some(v => v.id === h.vin_id));
      return json(ut);
    }
    return json({}, 405);
  });
}

(async () => {
  fs.mkdirSync(OUT, {recursive: true});
  const browser = await chromium.launch({args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  const feil = [];
  const kjor = async (navn, viewport, steg, ekstra) => {
    const ctx = await browser.newContext({viewport, deviceScaleFactor: 1});
    const page = await ctx.newPage();
    page.on('console', m => { if (m.type() === 'error') feil.push(`${navn}: ${m.text()}`); });
    page.on('pageerror', e => feil.push(`${navn}: ${e.message}`));
    await page.route(`${ORIGIN}/**`, serve);
    if (ekstra) await ekstra(page);
    await page.goto(`${ORIGIN}/index.html`);
    await vent(page, () => window.map && window.map.loaded());
    await idle(page);
    await steg(page);
    await ctx.close();
  };
  const bilde = (page, n) => page.screenshot({path: path.join(OUT, n + '.png')});

  await kjor('desktop', {width: 1400, height: 860}, async page => {
    await bilde(page, '1-region');
    await vent(page, () => window.sokKlart === true);
    // Søk med skrivefeil og uten aksent
    await page.fill('#q', 'cramnt');
    await page.waitForTimeout(300);
    const treff = await page.$$eval('#res button', b => b.slice(0, 3).map(x => x.innerText.replace(/\n/g, ' | ')));
    console.log('søk «cramnt»:', treff);
    await page.keyboard.press('Enter');
    await idle(page);
    await bilde(page, '2-landsby-cramant');
    // Klikk i kartet ved nær zoom gir lieu-dit; Tilbake går til landsbyen
    await page.mouse.click(500, 460);
    await page.waitForTimeout(300);
    console.log('klikk:', (await page.innerText('#view')).split('\n').slice(1, 3).join(' | '));
    await page.click('[data-tilbake]');
    await idle(page);
    console.log('tilbake:', (await page.innerText('#view')).split('\n').slice(1, 3).join(' | '));
    // Underregion fra panelet
    await page.click('[data-region="cdb"]');
    await idle(page);
    await bilde(page, '3-region-cote-des-blancs');
    // Lieu-dit
    await page.fill('#q', 'les bionnes');
    await page.waitForTimeout(300);
    console.log('søk «les bionnes»:', await page.$$eval('#res button', b => b.slice(0, 2).map(x => x.innerText.replace(/\n/g, ' | '))));
    await page.keyboard.press('Enter');
    await idle(page);
    await page.waitForTimeout(800);
    await bilde(page, '4-lieu-dit-bionnes');
    console.log('panel:', (await page.innerText('#view')).replace(/\n+/g, ' | ').slice(0, 200));
    // Cru-farger og kartbakgrunn
    await page.evaluate(() => window.map.jumpTo({center: [4.03, 49.05], zoom: 10.3}));
    await page.click('#layersBtn');
    await page.check('input[name=farge][value=cru]');
    await idle(page);
    await bilde(page, '5-cru-landsbynivaa');
    await page.check('input[name=bg][value=plan]');
    await idle(page);
    await bilde(page, '6-plan-ign');
  });

  await kjor('mobil', {width: 390, height: 844}, async page => {
    await bilde(page, '7-mobil-region');
    await page.fill('#q', 'verzenay');
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await idle(page);
    await bilde(page, '8-mobil-verzenay');
  });

  // Logg med falske Supabase-svar (oppdiktede testdata, ingen ekte database)
  await kjor('logg', {width: 1400, height: 860}, async page => {
    await page.click('#kontoBtn');
    await page.fill('input[name=epost]', 'test@example.invalid');
    await page.fill('input[name=passord]', 'hemmelig');
    await page.click('#loggInn button');
    // Kjelleren er hjemmesiden etter innlogging
    await vent(page, () => document.querySelectorAll('#kjeller:not([hidden]) .flaske').length > 0, 15000);
    await page.waitForTimeout(800);
    console.log('reolen:', (await page.innerText('#kjeller')).replace(/\n+/g, ' | ').slice(0, 300));
    console.log('utsnitt plassert:', await page.$eval('.flaske[data-kvin="v1"] img', i => i.complete && i.naturalWidth > 0 && i.style.position === 'absolute'));
    await bilde(page, '9a-kjeller-reolen');
    await page.click('.flaske[data-kvin="v1"]');
    await page.waitForTimeout(600);
    console.log('arket:', (await page.innerText('#ark')).replace(/\n+/g, ' | ').slice(0, 300));
    await bilde(page, '9b-kjeller-ark');
    await page.click('[data-vinmark]');
    await idle(page);
    await page.waitForTimeout(1500);
    console.log('vinmarken:', await page.evaluate(() => [document.getElementById('kjeller').hidden, map.getZoom().toFixed(1), !!document.querySelector('.polaroid img[src]'),
      document.getElementById('view').innerText.split('\n').slice(0, 3).join(' | ')]));
    await bilde(page, '9c-kjeller-vinmarken');
    await page.click('[data-til-kjeller]');
    await page.waitForTimeout(500);
    console.log('tilbake til kjelleren:', await page.evaluate(() => [!document.getElementById('kjeller').hidden, document.getElementById('ark').classList.contains('åpen'), !document.querySelector('.polaroid')]));
    await page.click('[data-lukk]');
    await page.click('[data-sort="kjeller"]');
    console.log('i kjelleren:', await page.$$eval('#hyller .flaske', b => b.map(x => x.dataset.kvin)));
    await page.click('#kontoBtn');
    await page.waitForTimeout(500);
    console.log('kjeller:', (await page.innerText('#view')).replace(/\n+/g, ' | ').slice(0, 260));
    await bilde(page, '9-logg-kjeller');
    await page.click('[data-vin="v1"]');
    await page.waitForTimeout(300);
    console.log('vin:', (await page.innerText('#view')).replace(/\n+/g, ' | ').slice(0, 300));
    await bilde(page, '10-logg-vin');
    console.log('markert lieu-dit:', JSON.stringify(await page.evaluate(() => [map.getFilter('ld-valgt'), map.getFilter('logg-ld')])));
    // Fra søket flyr kartet til lieu-diten vinen kommer fra
    await page.fill('#q', 'cuvée test');
    await page.waitForTimeout(300);
    await page.click('#res button');
    await idle(page);
    console.log('zoom etter vinsøk:', await page.evaluate(() => map.getZoom().toFixed(1)));
    await bilde(page, '10b-logg-vin-lieu-dit');
    // Rediger en drukket-hendelse: feltene er fylt ut, endringen lagres
    await page.click('[data-rediger-hendelse="h2"]');
    console.log('rediger utfylt:', await page.$eval('#hendelseSkjema', f => [f.dato.value, f.personer.value, f.karakter.value, f.querySelector('[name=kilde]:checked').value].join(' | ')));
    await page.fill('#hendelseSkjema [name=karakter]', '93');
    await page.fill('#hendelseSkjema [name=sted]', 'Testbar');
    await page.click('#hendelseSkjema button[type=submit]');
    await vent(page, () => !document.querySelector('#hendelseSkjema') && /Historikk/.test(document.getElementById('view').innerText), 15000);
    console.log('etter redigering:', (await page.innerText('#view')).split('Historikk')[1].replace(/\n+/g, ' | ').slice(0, 120));
    await page.click('[data-landsby-insee="51196"]');
    await idle(page);
    console.log('landsby:', (await page.innerText('#view')).split('Produsenter')[1]?.replace(/\n+/g, ' | ').slice(0, 160));
    await bilde(page, '11-logg-landsby-med-produsent');
    await page.fill('#q', 'testprod');
    await page.waitForTimeout(300);
    console.log('søk «testprod»:', await page.$$eval('#res button', b => b.slice(0, 3).map(x => x.innerText.replace(/\n/g, ' | '))));
    await page.keyboard.press('Escape');

    // Ny flaske: kjent produsent og cuvée fyller inn feltene; drukket med karakter og bilde
    await page.click('#kontoBtn');
    await page.click('[data-ny-vin]');
    await page.fill('#vinSkjema [name=produsent]', 'Testprodusent');
    await page.fill('#vinSkjema [name=cuvee]', 'Cuvée Test');
    await page.dispatchEvent('#vinSkjema [name=cuvee]', 'change');
    console.log('utfylt fra cuvée:', await page.$eval('#vinSkjema', f => [f.stil.value, f.druer.value, f.landsby.value, f.lieu_dit.value].join(' | ')));
    await page.fill('#vinSkjema [name=aargang]', '2020');
    await page.check('#vinSkjema [name=type][value=drukket]', {force: true});
    await page.fill('[data-for=drukket] [name=karakter]', '94');
    await page.fill('[data-for=drukket] [name=personer]', 'Testvenn');
    await page.setInputFiles('[data-for=drukket] [name=bilder]', {name: 'glass.png', mimeType: 'image/png', buffer: PNG});
    await bilde(page, '12-skjema-ny-flaske');
    await page.click('#vinSkjema button[type=submit]');
    await vent(page, () => !document.querySelector('#vinSkjema') && /Historikk/.test(document.getElementById('view').innerText), 15000);
    await page.waitForTimeout(500);
    console.log('lagret vin:', (await page.innerText('#view')).replace(/\n+/g, ' | ').slice(0, 260));
    console.log('bilder i panelet:', await page.$$eval('#view .galleri img', i => i.map(x => x.complete && x.naturalWidth > 0)));
    // Kjøpt flere
    await page.click('[data-kjopt]');
    await page.fill('#hendelseSkjema [name=antall]', '6');
    await page.fill('#hendelseSkjema [name=pris]', '389,50');
    await page.click('#hendelseSkjema button[type=submit]');
    await vent(page, () => !document.querySelector('#hendelseSkjema'), 15000);
    console.log('etter kjøp:', (await page.innerText('#view .facts')).replace(/\n+/g, ' '));
    await bilde(page, '13-vin-etter-kjop');
    // Feil i skjema vises
    await page.click('[data-rediger-vin]');
    await page.fill('#vinSkjema [name=landsby]', 'Finnesikke');
    await page.click('#vinSkjema button[type=submit]');
    await page.waitForTimeout(300);
    console.log('feilmelding:', await page.innerText('#vinSkjema .feil'));
    await page.click('[data-avbryt]');
    // Slett hendelse (to trykk)
    await page.click('[data-slett-hendelse]');
    await page.click('[data-slett-hendelse]'); // dobbelttrykk skal ikke slette
    await page.waitForTimeout(900);
    await page.click('[data-slett-hendelse]');
    await page.waitForTimeout(800);
    console.log('etter sletting:', (await page.innerText('#view .facts')).replace(/\n+/g, ' '));
    // Ny produsent med cuvée
    await page.click('#kontoBtn');
    await page.click('[data-ny-produsent]');
    await page.fill('#produsentSkjema [name=navn]', 'Ny Testprodusent');
    await page.fill('#produsentSkjema [name=landsby]', 'Avize');
    await page.fill('#produsentSkjema [name=c_navn]', 'Testcuvée');
    await page.click('#produsentSkjema button[type=submit]');
    await vent(page, () => !document.querySelector('#produsentSkjema'), 15000);
    console.log('ny produsent:', (await page.innerText('#view')).replace(/\n+/g, ' | ').slice(0, 200));
  }, falskSupabase);
  await kjor('mobil-skjema', {width: 390, height: 844}, async page => {
    await page.click('#kontoBtn');
    await page.fill('input[name=epost]', 'test@example.invalid');
    await page.fill('input[name=passord]', 'hemmelig');
    await page.click('#loggInn button');
    await vent(page, () => document.querySelectorAll('#kjeller:not([hidden]) .flaske').length > 0, 15000);
    await page.waitForTimeout(800);
    await bilde(page, '14a-mobil-kjeller');
    await page.click('.flaske[data-kvin="v1"]');
    await page.waitForTimeout(600);
    await bilde(page, '14b-mobil-ark');
    await page.click('[data-vinmark]');
    await idle(page);
    await page.waitForTimeout(1500);
    await bilde(page, '14c-mobil-vinmarken');
    await page.click('#kontoBtn');
    await page.click('[data-ny-vin]');
    await page.check('#vinSkjema [name=type][value=drukket]', {force: true});
    await page.fill('[data-for=drukket] [name=karakter]', '90');
    await page.waitForTimeout(300);
    await bilde(page, '14-mobil-skjema');
  }, falskSupabase);

  await browser.close();
  console.log(feil.length ? 'FEIL:\n' + feil.join('\n') : 'Ingen feil i konsollen.');
})();
