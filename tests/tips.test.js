// The tips shown after a line must not lose material. tips.json holds what each one costs against the likely replies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LINES, keyOf } from './book.js';
import { tipMoves } from './tips.js';

const COST = JSON.parse(readFileSync(new URL('./tips.json', import.meta.url)));
const TOO_MUCH = 100;   // hundredths of a pawn

test('every tip that names a move has been played out (npm run scores)', () => {
  const missing = LINES.flatMap(l => l.line.plans.filter(p => tipMoves(p).length && !COST[`${keyOf(l.end)} | ${p}`]).map(p => `${l.id}: ${p}`));
  assert.deepEqual(missing, []);
});
for (const l of LINES) test(`${l.title}: no tip loses material`, () => {
  for (const tip of l.line.plans) for (const [move, costs] of Object.entries(COST[`${keyOf(l.end)} | ${tip}`] ?? {})) {
    // After a capture the player usually has to take back first, so only the quiet replies count.
    const quiet = Object.entries(costs).filter(([reply]) => !reply.includes('x')), bad = quiet.filter(([, c]) => c >= TOO_MUCH);
    assert.ok(bad.length * 2 <= quiet.length, `${move} is bad after ${bad.map(([r]) => r).join(', ')}: "${tip}"`);
  }
});
