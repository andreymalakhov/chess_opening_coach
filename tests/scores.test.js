// Checks the quality of the moves with saved Stockfish scores (see update-scores.js).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LINES, keyOf } from './book.js';

const SCORES = JSON.parse(readFileSync(new URL('./scores.json', import.meta.url)));
const MOVE_LIMIT = 75;    // most that one recommended move may cost, in hundredths of a pawn
const GAMBITS = { "kingsgambit f4": 100 };  // a real sacrifice on purpose; the coach says so
const END_LIMIT = -100;   // worst final position for the player

for (const l of LINES) describe(l.title, () => {
  const mine = fen => {
    const s = SCORES[keyOf(fen)];
    assert.notEqual(s, undefined, 'This position has no engine score yet. Run: npm run scores');
    return l.opening.side === 'w' ? s : -s;
  };
  test('no recommended move is a mistake', () => {
    for (const p of l.plies.filter(p => p.mine)) {
      const cost = mine(p.before) - mine(p.after);
      const limit = p.number === 2 && GAMBITS[`${l.opening.id} ${p.san}`] || MOVE_LIMIT;
      assert.ok(cost <= limit, `move ${p.number}, ${p.san}, costs ${cost / 100} pawns`);
    }
  });
  test('ends in a playable position', () => assert.ok(mine(l.end) >= END_LIMIT, `final score is ${mine(l.end) / 100}`));
});
