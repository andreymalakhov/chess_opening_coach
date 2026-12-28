// Every text of the game must have a Russian version that talks about the same squares and moves.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STARTS } from '../openings.js';
import { OPENINGS, parse } from './book.js';
import RU from '../ru.js';
import { t, sanText, setLang } from '../i18n.js';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const book = new Set([...STARTS.map(s => s[0]), ...OPENINGS.flatMap(o => [o.name, o.level, o.idea, o.watch,
  ...o.lines.flatMap(l => [l.name, l.watch, ...l.plans, ...parse(l.moves).map(m => m.note)])])].filter(Boolean));
const page = [...read('index.html').matchAll(/data-(?:t|label)="([^"]+)"/g)].map(m => m[1]);
const levels = [...read('engine.js').matchAll(/name: '([^']+)'/g)].map(m => m[1]);
// Texts in app.js: string literals that start with a capital letter or a {value} and have more than one word, or are short button names.
const app = [...read('app.js').matchAll(/'((?:[A-Z]|\{(?:move|line|n)\})[^'\n]*)'/g)].map(m => m[1]).filter(s => /^[A-Z][a-z]+$|[a-z}] /.test(s) && !/^(Arrow|Escape)/.test(s));

describe('Russian', () => {
  test('the opening book is fully translated', () => assert.deepEqual([...book].filter(s => !RU[s]), []));
  test('the page, levels and messages are fully translated', () => {
    assert.ok(app.length > 60, `only ${app.length} texts found in app.js`);
    assert.deepEqual([...page, ...levels, ...app].filter(s => !RU[s]), []);
  });
  test('there are no leftovers for texts that are gone', () => {
    const all = read('app.js') + read('index.html') + read('engine.js');
    assert.deepEqual(Object.keys(RU).filter(s => !book.has(s) && !all.includes(s)), []);
  });
  test('translations keep the moves, squares and values', () => {
    const facts = s => [new Set(s.match(/[a-h][1-8]/g)), s.match(/[KQRBN][a-h]?x?[a-h][1-8]/g)?.sort(), s.match(/\{\w+\}/g)?.sort()];
    const missing = Object.entries(RU).filter(([en, ru]) => { const a = facts(en), b = facts(ru); return [...a[0]].some(x => !b[0].has(x)) || String(a[1]) !== String(b[1]) || String(a[2]) !== String(b[2]); });
    assert.deepEqual(missing, []);
  });
  test('moves are shown with Russian piece letters', () => {
    setLang('ru');
    assert.equal(sanText('Nbxd2+ ...Qa5 Kh1 Rxc3 Be7 e8=Q# O-O-O O-O exd5'), 'Кbxd2+ ...Фa5 Крh1 Лxc3 Сe7 e8=Ф# 0-0-0 0-0 exd5');
    assert.equal(t('Play {move}', { move: 'Nf3' }), 'Сыграйте Кf3');
    setLang('en');
    assert.equal(t('Play {move}', { move: 'Nf3' }), 'Play Nf3');
  });
});
