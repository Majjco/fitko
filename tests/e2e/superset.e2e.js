// Supersety podľa skutočnej tabuľky trénera (v33): „ + “ medzi cvikmi, vlastné série každého cviku,
// a nevyplnený formulár sa obnoví, keď tréner plán zmení.
const { chromium } = require('playwright');
const { createMock, route } = require('./mock.js');
function assert(c, msg) { if (!c) throw new Error('FAIL: ' + msg); console.log('ok -', msg); }
const W = 60;
const row = (a, b, exs) => { const r = Array(W).fill(''); r[0] = a; r[1] = b || ''; (exs || []).forEach((ex, i) => ex && ex.forEach((v, k) => { r[3 + i * 9 + k] = v; })); return r; };
const head = row('', 'DATE'); [0, 1, 2, 3, 4, 5].forEach((i) => { head[3 + i * 9] = 'EXERCISE ' + (i + 1); });
const T3 = [
  ['SMITH MACHINE ROMANIAN DEADLIFT', '2X~7', '22-25', '7-8', '', '2x7', '30', '7.5', ''],
  ['SEATED DB OVERHEAD PRESS + DB LATERAL RAISES', '2X~8 + 2X~12+', '10 + 6', '8 + 9', '', '2x10 a 2x13', '10 a 6', '8.5 a 9', ''],
];
const T4 = (rdl) => [
  ['SMITH MACHINE ROMANIAN DEADLIFT', '2X~7', rdl, '7-8', '', '', '', '', ''],
  ['SEATED DB OVERHEAD PRESS + DB LATERAL RAISES', '2X~9 + 2X~14', '12 + 6', '8 + 10', '', '', '', '', ''],
];
const grid = (rdl) => [head, row('WEEK 3'), row('DAY 3', '2026-11-25', T3), row('WEEKLY AVG'), row('WEEK 4'), row('DAY 3', '2026-12-02', T4(rdl)), row('WEEKLY AVG')];
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const mock = createMock({ title: 'Marian' });
  mock.grid = grid('22-25');
  await route(page, mock);
  await page.clock.setFixedTime(new Date('2026-12-02T07:30:00'));
  await page.addInitScript(() => localStorage.setItem('fitko.config', JSON.stringify({ scriptUrl: 'https://script.google.com/macros/s/TEST/exec', token: 't' })));
  await page.goto('http://localhost:8765/index.html'); await page.waitForSelector('.hero');
  await page.click('.hero [data-action=open-day]'); await page.waitForSelector('.logc');
  assert(await page.isVisible('.logc textarea.note'), 'pole na poznámku pre trénera je vždy viditeľné');
  assert(await page.inputValue('.logc input[data-cur=kg]') === '22', 'RDL predvyplnené pôvodným plánom 22');

  // tréner zmení plán na 32-35, klient apku otvorí znova (formulár nemenil)
  mock.grid = grid('32-35');
  await page.click('[data-action=back]');
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('fitko.plan')); p.fetchedAt = 0; localStorage.setItem('fitko.plan', JSON.stringify(p)); });
  await page.reload(); await page.waitForSelector('.hero'); await page.waitForTimeout(300);
  await page.click('.hero [data-action=open-day]'); await page.waitForSelector('.logc');
  assert(await page.inputValue('.logc input[data-cur=kg]') === '32', 'po zmene plánu trénerom je predvyplnené 32');

  // superset s „ + “ → formulár s ± a vlastné série pre každý cvik
  await page.click('.steps button:nth-of-type(2)'); await page.waitForTimeout(150);
  const vals = await page.$$eval('.logc input[data-cur]', (x) => x.map((e) => `${e.dataset.cur}${e.dataset.p}=${e.value}`).join(' '));
  assert(vals === 'sets0=2 reps0=9 kg0=12 sets1=2 reps1=14 kg1=6', 'superset „2X~9 + 2X~14 · 12 + 6“ v ± formulári: ' + vals);
  await page.click('[data-action=cur][data-k=sets][data-p="1"][data-d="1"]');
  await page.click('[data-action=ex-rpe][data-p="0"][data-value="8"]');
  await page.click('[data-action=ex-rpe][data-p="1"][data-value="9.5"]');
  await page.fill('.logc textarea.note', 'ľavé rameno trochu cítim');
  await page.click('[data-action=ex-save]'); await page.waitForTimeout(300);
  const f = mock.posts.find((p) => p.name === 'SEATED DB OVERHEAD PRESS + DB LATERAL RAISES').fields;
  assert(f.sets === '2x9 a 3x14' && f.weight === '12 a 6' && f.rpe === '8 a 9,5' && f.note === 'ľavé rameno trochu cítim', 'zápis s rôznymi sériami a poznámkou: ' + JSON.stringify(f));
  await browser.close();
  assert(errors.length === 0, 'žiadne JS chyby' + (errors.length ? ': ' + errors.join(' | ') : ''));
})().catch((e) => { console.error(e.message); process.exit(1); });
