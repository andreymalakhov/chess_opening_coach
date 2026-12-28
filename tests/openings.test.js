// Fast checks of the opening book. Run with: npm test
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Chess, OPENINGS, LINES, keyOf } from './book.js';

const NAMES = JSON.parse(readFileSync(new URL('./names.json', import.meta.url)));
const TYPES = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };

// "the c4 bishop" and "the king on e6" must match the board in front of the player.
function wrongPieces(text, fen) {
  const chess = new Chess(fen), wrong = [];
  for (const m of text.matchAll(/\b([a-h][1-8]) (pawn|knight|bishop|rook|queen|king)\b|\b(king|pawn) on ([a-h][1-8])\b/g))
    if (chess.get(m[1] || m[4])?.type !== TYPES[m[2] || m[3]]) wrong.push(m[0]);
  return wrong;
}

describe('the book as a whole', () => {
  test('has 20 openings and 71 lines, with unique ids and line names', () => {
    assert.equal(OPENINGS.length, 20);
    assert.equal(LINES.length, 71);
    assert.equal(new Set(OPENINGS.map(o => o.id)).size, 20);
    assert.equal(new Set(LINES.map(l => l.id)).size, 71);
  });
  for (const o of OPENINGS) test(`${o.name} is complete`, () => {
    for (const k of ['id', 'name', 'level', 'eco', 'idea', 'watch']) assert.ok(o[k], `${k} is missing`);
    assert.match(o.side, /^[wb]$/);
    assert.ok(o.show > 0 && o.show <= LINES.find(l => l.opening === o).plies.length, 'show must fit inside the first line');
  });
  for (const o of OPENINGS) test(`${o.name}: the coach never has two answers for one position`, () => {
    const answer = new Map();
    for (const l of LINES.filter(l => l.opening === o)) for (const p of l.plies.filter(p => p.mine)) {
      const k = keyOf(p.before);
      assert.equal(p.san, answer.get(k) ?? p.san, `${l.line.name}, move ${p.number}`);
      answer.set(k, p.san);
    }
  });
  for (const o of OPENINGS) test(`${o.name}: no line ends in the middle of another line`, () => {
    const lines = LINES.filter(l => l.opening === o);
    for (const l of lines) for (const other of lines.filter(x => x !== l))
      assert.ok(!other.plies.some(p => keyOf(p.after) === keyOf(l.end)), `${l.line.name} ends inside ${other.line.name}`);
  });
});

for (const l of LINES) describe(l.title, () => {
  test('every move is legal and written correctly', () => {
    assert.equal(l.error, null);
    for (const p of l.plies) assert.equal(p.san, p.exact);
  });
  test('has a sensible length', () => {
    const moves = Math.ceil(l.plies.length / 2), main = l.opening.lines[0] === l.line;
    assert.ok(main ? moves >= 12 && moves <= 15 : moves >= 5 && moves <= 15, `${moves} moves`);
  });
  test('ends with a move by the player', () => assert.equal(l.plies.at(-1).mine, true));
  test('every move of the player is explained', () => {
    const notes = new Map();
    for (const x of LINES.filter(x => x.opening === l.opening)) for (const p of x.plies) if (p.note) notes.set(keyOf(p.before) + p.san, p.note);
    for (const p of l.plies.filter(p => p.mine)) assert.ok(notes.has(keyOf(p.before) + p.san), `move ${p.number}, ${p.san}`);
  });
  test('reaches the position that the Lichess openings list gives for its name', () => {
    const want = NAMES[l.id];
    assert.ok(want, 'add this line to names.json');
    const c = new Chess(); c.loadPgn(want.moves);
    assert.ok(l.plies.some(p => keyOf(p.after) === keyOf(c.fen())), `${want.eco} ${want.name}`);
  });
  test('explanations name pieces that are really there', () => {
    for (const p of l.plies) {
      const gone = wrongPieces(p.note, p.after).filter(x => wrongPieces(x, p.before).length); // a note may name the piece just taken
      assert.deepEqual(gone, [], `move ${p.number}, ${p.san}: ${p.note}`);
    }
  });
  test('has three plans that fit its final position', () => {
    assert.equal(l.line.plans?.length, 3);
    for (const plan of l.line.plans) assert.deepEqual(wrongPieces(plan, l.end), [], plan);
  });
});

describe('tactics that the coach explains', () => {
  const after = moves => { const c = new Chess(); moves.split(' ').forEach(m => c.move(m)); return c; };
  const line = id => LINES.find(l => l.id === id).plies.map(p => p.san).join(' ');
  test('Ruy Lopez trap: taking the last knight with the rook allows mate', () => {
    const c = after(line('ruy / Steinitz Defence and Tarrasch trap') + ' Bxe4 Nxe4 Nxe4 Rxe4 Rd1+ Re1 Rxe1#');
    assert.ok(c.isCheckmate());
  });
  test('Hungarian Defence: the d5 fork that 7.d5 avoids hits a bishop and a knight', () => {
    const c = after('e4 e5 Nf3 Nc6 Bc4 Be7 d4 d6 O-O Nf6 Nc3 O-O h3 Nxe4 Nxe4 d5');
    assert.deepEqual([c.get('c4')?.type, c.get('e4')?.type, c.get('d5')?.type], ['b', 'n', 'p']);
  });
  test("Queen's Gambit, greedy ...b5: the queen attacks the a8 rook", () => {
    const c = after(line('qg / Accepted, greedy b5') + ' h6');
    assert.ok(c.moves().includes('Qxa8'));
  });
  test('Vienna: after ...Ne4 and the knight trade, Bc4 is check', () => {
    assert.ok(after(line('vienna / Vienna Gambit main line') + ' Ne4 Nxe4 dxe4 Bc4+').inCheck());
  });
});
