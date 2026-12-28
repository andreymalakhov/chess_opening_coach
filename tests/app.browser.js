// Plays the real game in a browser. Needs Playwright: npm install --no-save playwright && npx playwright install chromium
// Run with: npm run test:app
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess, OPENINGS, LINES } from './book.js';
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright').then(m => m.default ?? m);

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPE = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const servers = [];
const serve = (root, cache) => new Promise(done => {
  const s = http.createServer((q, r) => {
    const f = join(root, q.url.split('?')[0].replace(/\/$/, '/index.html'));
    if (!existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPE[extname(f)] || 'text/plain', 'cache-control': cache }); r.end(readFileSync(f));
  }).listen(0, '127.0.0.1', () => { servers.push(s); done(`http://localhost:${s.address().port}/`); });
});
let browser, site;
before(async () => { browser = await chromium.launch(); site = await serve(ROOT, 'no-store'); });
after(async () => { await browser.close(); servers.forEach(s => { s.close(); s.closeAllConnections(); }); });

const words = s => s.split(' ').filter(Boolean);
const saved = (op, side, moves, more = {}) => ({ op, side, target: null, choice: 'any', surprise: null, hinted: false, flipped: false, ended: null, marks: moves.map(() => 0), moves, ...more });
async function open(game, settings = {}, size = { width: 1100, height: 900 }) {
  const context = await browser.newContext({ viewport: size, serviceWorkers: 'block' }), page = await context.newPage();
  page.problems = []; page.on('pageerror', e => page.problems.push(e.message)); page.on('console', m => m.type() === 'error' && page.problems.push(m.text()));
  await page.addInitScript(([g, s]) => {
    if (sessionStorage.ready) return; sessionStorage.ready = 1;
    if (g) localStorage['ot.game'] = JSON.stringify(g);
    localStorage['ot.settings'] = JSON.stringify(s);
  }, [game, { level: 0, help: 'guide', lang: 'en', ...settings }]);
  await page.goto(site + (game ? '#play' : '')); await page.waitForSelector(game ? '#coach > *' : '.card');
  return page;
}
const coach = p => p.locator('#coach').innerText();
const count = p => p.locator('#moves ol button').count();
const tap = async (p, from, to) => { await p.click(`[data-s=${from}]`); await p.click(`[data-s=${to}]`); };
const myTurn = (p, n) => p.waitForFunction(n => document.querySelectorAll('#moves ol button').length === n && !document.querySelector('#hint').disabled, n);
const progress = p => p.evaluate(() => JSON.parse(localStorage['ot.progress'] || '{}'));
// Plays a line from the start by tapping the moves. `at(n)` runs before move n.
async function playLine(p, l, at = () => {}) {
  await p.locator('.card', { has: p.locator(`b:text-is("${l.opening.name}")`) }).click();
  await p.locator('#lines button').nth(l.opening.lines.indexOf(l.line)).click();
  for (const [n, m] of l.plies.entries()) if (m.mine) {
    await myTurn(p, n); await at(n);
    const mv = new Chess(m.before).move(m.san); await tap(p, mv.from, mv.to);
  }
}
const SHORT = LINES.find(l => l.id === 'kingsgambit / Declined, bishop to c5');
const all = (name, fn) => test(name, { timeout: 60000 }, fn);

all('a quick move after Take back is not called a mistake', async () => {
  const p = await open(saved('free', 'w', words('e4 e5 Nf3 Nc6 Nxe5 Nxe5')));
  await tap(p, 'b1', 'c3'); await p.click('#undo'); await tap(p, 'd2', 'd4');
  await p.waitForFunction(() => document.querySelectorAll('#moves ol button').length === 8 || /Careful/.test(document.querySelector('#coach').textContent));
  assert.doesNotMatch(await coach(p), /Careful/);
});
all('a real mistake still gets a warning', async () => {
  const p = await open(saved('free', 'w', words('e4 e5 Nf3 Nc6')));
  await tap(p, 'f3', 'd4');
  await p.waitForFunction(() => /Careful with Nd4/.test(document.querySelector('#coach').textContent));
});
all('the ideas are open right after the line, then fold away', async () => {
  const l = SHORT, sans = l.plies.map(m => m.san), i = l.opening.lines.indexOf(l.line);
  const p = await open(saved(l.opening.id, 'w', [...sans, 'O-O'], { target: i, ended: i }));
  assert.match(await coach(p), /Opening complete/);
  const c = new Chess(l.end); for (const m of words('O-O Bb5 Bg4 Be3 Nc6 Bxc6 bxc6')) c.move(m);
  const q = await open(saved(l.opening.id, 'w', [...sans, ...c.history()], { target: i, ended: i }));
  assert.doesNotMatch(await coach(q), /Opening complete/);
  assert.match(await coach(q), /Your move/);
  await q.click('#coach summary'); assert.equal(await q.locator('#coach li:visible').count(), 3);
});
all('check is announced even while the ideas are fresh', async () => {
  const l = LINES.find(l => l.id === 'vienna / Vienna Gambit main line');
  const p = await open(saved('vienna', 'w', [...l.plies.map(m => m.san), 'Bc5+'], { target: 0, ended: 0 }));
  assert.match(await coach(p), /You are in check/);
});
for (const [moves, side, name] of [
  ['d4 Nf6 c4 e6 Nf3 b6', 'w', "Queen's Indian Defence"], ['d4 Nf6 c4 g6 Nc3 d5', 'w', 'Grünfeld Defence'], ['d4 Nf6 c4 g6 Nc3 Bg7', 'w', "King's Indian Defence"],
  ['c4 e6 d4 d5', 'w', "Queen's Gambit Declined"], ['d4 d5 c4 c6', 'w', 'Slav Defence'], ['e4 c5 Nf3 d6', 'w', 'Sicilian Defence'],
  ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', 'w', 'Sicilian, Dragon'], ['d4 Nf6 c4 e6 Nc3 Bb4', 'w', 'Nimzo-Indian Defence'],
  ['d4 Nf6 Nf3 e6', 'w', null], ['c4 Nf6 d4 c5', 'w', null], ['e4 e5 Nf3 Nc6', 'w', null]])
  all(`free game: ${moves} is ${name ?? 'not named'}`, async () => {
    const text = await coach(await open(saved('free', side, words(moves))));
    if (name) assert.ok(text.includes(`Opening: ${name}.`), text); else assert.doesNotMatch(text, /Opening:/);
  });
all('a line counts as from memory only when no move was shown', async () => {
  const p = await open(null);
  await playLine(p, SHORT, async n => { if (n >= SHORT.plies.length - 1) await p.selectOption('#help', 'recall'); });
  await p.waitForFunction(() => localStorage['ot.progress']);
  assert.equal((await progress(p)).kingsgambit[SHORT.line.name], 1);
  const q = await open(null, { help: 'recall' }); await playLine(q, SHORT);
  await q.waitForFunction(() => localStorage['ot.progress']);
  assert.equal((await progress(q)).kingsgambit[SHORT.line.name], 2);
});
all('a hint is remembered after a reload', async () => {
  const p = await open(saved('italian', 'w', ['e4', 'e5'], { target: 0 }), { help: 'recall' });
  await p.click('#hint'); await p.reload(); await p.waitForSelector('#coach h2');
  assert.equal(await p.evaluate(() => JSON.parse(localStorage['ot.game']).hinted), true);
});
all('memory mode says that a wrong move makes the run guided', async () => {
  const p = await open(saved('italian', 'w', ['e4', 'e5'], { target: 0 }), { help: 'recall' });
  await tap(p, 'a2', 'a3'); assert.match(await coach(p), /now counts as guided/);
});
all('the choice of promotion piece can be closed', async () => {
  const game = saved('free', 'w', words('a4 b5 axb5 a6 bxa6 Bb7 a7 Nf6')), p = await open(game), box = p.locator('#promo');
  await tap(p, 'a7', 'b8'); assert.ok(await box.isVisible());
  await p.keyboard.press('Escape'); assert.ok(!await box.isVisible());
  await tap(p, 'a7', 'b8'); await p.click('#coach'); assert.ok(!await box.isVisible());
  await tap(p, 'a7', 'b8'); await p.click('#undo'); assert.ok(!await box.isVisible()); assert.equal(await count(p), 8);
  await tap(p, 'a7', 'b8'); await p.click('#promo button >> nth=3');
  await p.waitForFunction(() => document.querySelector('[data-s=b8] .wn'));
});
all('dragging works, also to the promotion square, and Enter works right after a drag', async () => {
  const p = await open(saved('free', 'w', words('a4 b5 axb5 a6 bxa6 Bb7 a7 Nf6')));
  const mid = async s => { const b = await p.locator(`[data-s=${s}]`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const drag = async (a, b) => { await p.mouse.move(...await mid(a)); await p.mouse.down(); await p.mouse.move(...await mid(b), { steps: 6 }); await p.mouse.up(); };
  await drag('a7', 'b8'); await p.waitForTimeout(150); assert.ok(await p.locator('#promo').isVisible());
  await p.click('#promo button >> nth=0'); await myTurn(p, 10);
  await drag('d2', 'd2'); await drag('e2', 'e5'); await p.waitForTimeout(100);   // not a legal move, so the piece goes back
  await p.locator('[data-s=e2]').focus(); await p.keyboard.press('Enter');
  assert.equal(await p.locator('.sel').count(), 1);
});
all('Take back while the computer thinks keeps the surprise', async () => {
  const p = await open(saved('italian', 'w', ['e4', 'e5'], { target: 0, choice: 'surprise', surprise: 3 }));
  await tap(p, 'g1', 'f3'); await p.click('#undo'); await p.waitForTimeout(1500);
  assert.equal(await p.evaluate(() => JSON.parse(localStorage['ot.game']).surprise), 3);
  await tap(p, 'g1', 'f3'); await myTurn(p, 4);
  assert.match(await coach(p), /not in the opening book/);
});
all('Hint returns to the current position and draws an arrow', async () => {
  const p = await open(saved('italian', 'w', ['e4', 'e5'], { target: 0 }), { help: 'recall' });
  await p.click('#prev'); await p.click('#hint'); assert.equal(await p.locator('#arrows polygon').count(), 1);
});
all('a saved game with an unknown line does not stop the game', async () => {
  const p = await open(null); await p.evaluate(g => localStorage['ot.game'] = JSON.stringify(g), saved('italian', 'w', ['e4', 'e5'], { target: 9 }));
  await p.reload(); await p.waitForSelector('.card'); assert.deepEqual(p.problems, []);
});
all('Russian names the pieces with the right gender', async () => {
  const p = await open(saved('free', 'w', []), { lang: 'ru' }), label = s => p.locator(`[data-s=${s}]`).getAttribute('aria-label');
  assert.deepEqual([await label('a2'), await label('a8'), await label('b1'), await label('d8')], ['a2 белая пешка', 'a8 чёрная ладья', 'b1 белый конь', 'd8 чёрный ферзь']);
});
all('an update never stores old files', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'openings-'));
  try {
    cpSync(ROOT, dir, { recursive: true, filter: f => !['.git', 'node_modules', 'tests'].includes(basename(f)) });
    const url = await serve(dir, 'max-age=600'), context = await browser.newContext(), p = await context.newPage(), sw = join(dir, 'sw.js'), app = join(dir, 'app.js');
    const ready = async name => { while (!await p.evaluate(async name => (await caches.keys()).join() === name && !!await (await caches.open(name)).match('icon-192.png'), name)) await p.waitForTimeout(100); };
    const now = /openings-\d+/.exec(readFileSync(sw, 'utf8'))[0];
    await p.goto(url); await ready(now);
    writeFileSync(app, readFileSync(app, 'utf8') + '\n// NEW\n'); writeFileSync(sw, readFileSync(sw, 'utf8').replace(now, 'openings-999'));
    await p.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); }); await ready('openings-999');
    assert.ok(await p.evaluate(async () => (await (await caches.match('app.js')).text()).includes('// NEW')));
    await context.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
// Every line from start to finish, half of them in Russian and half at phone size. Eight at a time.
test('every line can be played to the end', { timeout: 400000 }, async () => {
  const todo = [...LINES.entries()], wrong = [];
  await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map(async () => {
    while (todo.length) {
      const [n, l] = todo.shift(), c = new Chess(), p = await open(null, { lang: n % 2 ? 'ru' : 'en', help: 'recall' }, n % 4 < 2 ? { width: 390, height: 844 } : undefined);
      try {
        await p.evaluate(i => document.querySelectorAll('.card')[i].click(), [...OPENINGS.filter(o => o.side === 'w'), ...OPENINGS.filter(o => o.side === 'b')].indexOf(l.opening));
        await p.locator('#lines button').nth(l.opening.lines.indexOf(l.line)).click();
        for (const [k, m] of l.plies.entries()) { if (m.mine) { await myTurn(p, k); const mv = new Chess(m.before).move(m.san); await tap(p, mv.from, mv.to); } }
        await p.waitForFunction(() => localStorage['ot.progress']);
        if ((await progress(p))[l.opening.id][l.line.name] !== 2) wrong.push(`${l.id}: not saved`);
        if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) wrong.push(`${l.id}: too wide`);
        if (p.problems.length) wrong.push(`${l.id}: ${p.problems}`);
      } catch (e) { wrong.push(`${l.id}: ${e.message.slice(0, 200)}`); }
      await p.context().close();
    }
  }));
  assert.deepEqual(wrong, []);
});
