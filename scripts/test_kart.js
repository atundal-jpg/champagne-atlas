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
    lieu_dit: 'Les Bionnes', stil: 'Blanc de Blancs', druer: 'Chardonnay', dosage: 2, dosagekategori: 'Extra Brut', kjeller: 2}],
  hendelser: [{id: 'h1', vin_id: 'v1', type: 'kjopt', dato: '2026-01-10', antall: 3, pris: 450, valuta: 'NOK', sted: 'Testbutikk'},
    {id: 'h2', vin_id: 'v1', type: 'drukket', dato: '2026-05-17', antall: 1, kilde: 'kjeller', personer: 'Testperson', karakter: 4, notater: 'Oppdiktet notat.'}]
};
async function falskSupabase(page) {
  await page.route('https://okytaguxdopkxiezbpcm.supabase.co/**', route => {
    const u = new URL(route.request().url());
    const json = (body, status = 200) => route.fulfill({status, body: JSON.stringify(body),
      headers: {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'}});
    if (route.request().method() === 'OPTIONS') return json({});
    if (u.pathname === '/auth/v1/token') {
      const exp = Math.floor(Date.now() / 1000) + 3600;
      const token = `${b64({alg: 'HS256', typ: 'JWT'})}.${b64({sub: TESTBRUKER.id, exp, role: 'authenticated', email: TESTBRUKER.email})}.sig`;
      return json({access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user: TESTBRUKER});
    }
    if (u.pathname === '/auth/v1/user') return json(TESTBRUKER);
    const t = u.pathname.replace('/rest/v1/', '');
    if (TESTDATA[t]) return json(TESTDATA[t]);
    return json({message: 'ukjent ' + u.pathname}, 404);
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
    await vent(page, () => /Min kjeller/.test(document.getElementById('kontoBtn').textContent), 15000);
    await page.waitForTimeout(500);
    console.log('kjeller:', (await page.innerText('#view')).replace(/\n+/g, ' | ').slice(0, 260));
    await bilde(page, '9-logg-kjeller');
    await page.click('[data-vin="v1"]');
    await page.waitForTimeout(300);
    console.log('vin:', (await page.innerText('#view')).replace(/\n+/g, ' | ').slice(0, 300));
    await bilde(page, '10-logg-vin');
    await page.click('[data-landsby-insee="51196"]');
    await idle(page);
    console.log('landsby:', (await page.innerText('#view')).split('Produsenter')[1]?.replace(/\n+/g, ' | ').slice(0, 160));
    await bilde(page, '11-logg-landsby-med-produsent');
    await page.fill('#q', 'testprod');
    await page.waitForTimeout(300);
    console.log('søk «testprod»:', await page.$$eval('#res button', b => b.slice(0, 3).map(x => x.innerText.replace(/\n/g, ' | '))));
  }, falskSupabase);

  await browser.close();
  console.log(feil.length ? 'FEIL:\n' + feil.join('\n') : 'Ingen feil i konsollen.');
})();
